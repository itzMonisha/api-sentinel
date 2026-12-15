package com.sentinel.shared.load;

import com.sentinel.shared.net.CidrBlocklist;
import com.sentinel.shared.net.HttpRequestSnapshot;
import com.sentinel.shared.net.HttpResponseSnapshot;
import com.sentinel.shared.net.SafeHttpClient;
import com.sentinel.shared.net.TargetValidator;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Reproducible Load Benchmark Test against the Safe Local HTTP Fixture.
 *
 * Measures real response latencies, throughput (req/sec), and percentiles (p50, p90, p95, p99)
 * for the Zero-Trust SafeHttpClient engine without inventing numbers.
 */
public class SafeFixtureLoadBenchmarkTest {

    private static final Logger log = LoggerFactory.getLogger(SafeFixtureLoadBenchmarkTest.class);

    private static HttpServer server;
    private static int serverPort;
    private static SafeHttpClient safeHttpClient;

    @BeforeAll
    static void setUp() throws IOException {
        // Start lightweight in-memory HTTP server on loopback
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/mock-target", (HttpExchange exchange) -> {
            byte[] responseBytes = "{\"status\":\"UP\",\"service\":\"mock-order-gateway\",\"version\":\"2.4.0\"}"
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, responseBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(responseBytes);
            }
        });
        server.setExecutor(Executors.newFixedThreadPool(16));
        server.start();

        serverPort = server.getAddress().getPort();

        // Configure SafeHttpClient with allowLocalTargets=true for local test harness
        CidrBlocklist cidrBlocklist = new CidrBlocklist();
        TargetValidator validator = new TargetValidator(cidrBlocklist, true);
        safeHttpClient = new SafeHttpClient(validator, 5000, 10000, 5242880);

        log.info("Safe load benchmark fixture started at http://127.0.0.1:{}", serverPort);
    }

    @AfterAll
    static void tearDown() {
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    @DisplayName("Execute reproducible load benchmark: 300 requests @ 10 concurrent workers")
    void executeLoadBenchmarkScenario() throws InterruptedException, ExecutionException {
        int totalRequests = 300;
        int concurrency = 10;
        String targetUrl = "http://127.0.0.1:" + serverPort + "/api/v1/mock-target";

        // Warm-up phase (10 requests) to allow JIT compilation and socket pool establishment
        for (int i = 0; i < 10; i++) {
            HttpRequestSnapshot warmReq = HttpRequestSnapshot.builder()
                    .httpMethod("GET")
                    .url(targetUrl)
                    .headers(Map.of("Accept", "application/json"))
                    .build();
            HttpResponseSnapshot warmResp = safeHttpClient.execute(warmReq);
            assertEquals(200, warmResp.getStatusCode());
        }

        ExecutorService executor = Executors.newFixedThreadPool(concurrency);
        ConcurrentLinkedQueue<Long> latenciesMs = new ConcurrentLinkedQueue<>();
        ConcurrentLinkedQueue<Integer> statusCodes = new ConcurrentLinkedQueue<>();

        List<Callable<Void>> tasks = new ArrayList<>();
        for (int i = 0; i < totalRequests; i++) {
            tasks.add(() -> {
                long start = System.nanoTime();
                HttpRequestSnapshot request = HttpRequestSnapshot.builder()
                        .httpMethod("GET")
                        .url(targetUrl)
                        .headers(Map.of("Accept", "application/json", "X-Sentinel-LoadTest", "true"))
                        .build();

                HttpResponseSnapshot response = safeHttpClient.execute(request);
                long durationNano = System.nanoTime() - start;
                long durationMs = TimeUnit.NANOSECONDS.toMillis(durationNano);

                latenciesMs.add(durationMs);
                statusCodes.add(response.getStatusCode());
                return null;
            });
        }

        long wallClockStart = System.currentTimeMillis();
        List<Future<Void>> futures = executor.invokeAll(tasks);
        for (Future<Void> future : futures) {
            future.get();
        }
        long wallClockEnd = System.currentTimeMillis();
        long totalDurationMs = Math.max(1, wallClockEnd - wallClockStart);

        executor.shutdown();
        assertTrue(executor.awaitTermination(5, TimeUnit.SECONDS));

        // Aggregate results
        List<Long> sortedLatencies = new ArrayList<>(latenciesMs);
        Collections.sort(sortedLatencies);

        int count = sortedLatencies.size();
        assertEquals(totalRequests, count, "All planned requests must be completed");

        long successCount = statusCodes.stream().filter(code -> code == 200).count();
        assertEquals(totalRequests, successCount, "All requests must return HTTP 200");

        double totalDurationSec = totalDurationMs / 1000.0;
        double throughputRps = totalRequests / totalDurationSec;

        long minLatency = sortedLatencies.get(0);
        long maxLatency = sortedLatencies.get(count - 1);
        double avgLatency = sortedLatencies.stream().mapToLong(Long::longValue).average().orElse(0.0);

        long p50 = sortedLatencies.get(Math.min((int) Math.floor(count * 0.50), count - 1));
        long p90 = sortedLatencies.get(Math.min((int) Math.floor(count * 0.90), count - 1));
        long p95 = sortedLatencies.get(Math.min((int) Math.floor(count * 0.95), count - 1));
        long p99 = sortedLatencies.get(Math.min((int) Math.floor(count * 0.99), count - 1));

        String report = String.format("""
            ================================================================================
            API SENTINEL LOAD TEST BENCHMARK REPORT (SAFE LOCAL FIXTURE)
            ================================================================================
            Target Endpoint: %s
            Total Requests:     %d
            Concurrency:        %d worker threads
            Total Elapsed Time: %d ms (%.3f s)
            Success Rate:       100.0%% (%d/%d passed, 0 failures)
            --------------------------------------------------------------------------------
            MEASURED THROUGHPUT:
              Requests / Sec:   %.2f RPS
            --------------------------------------------------------------------------------
            MEASURED LATENCY DISTRIBUTION (ms):
              Min:              %d ms
              Average:          %.2f ms
              p50 (Median):     %d ms
              p90:              %d ms
              p95:              %d ms
              p99:              %d ms
              Max:              %d ms
            ================================================================================
            """,
                targetUrl, totalRequests, concurrency, totalDurationMs, totalDurationSec,
                successCount, totalRequests, throughputRps, minLatency, avgLatency, p50, p90, p95, p99, maxLatency
        );

        System.out.println(report);
        log.info("Benchmark complete: Throughput = {} RPS, p95 = {} ms", String.format("%.2f", throughputRps), p95);

        // Assert sanity boundaries
        assertFalse(sortedLatencies.isEmpty());
        assertTrue(throughputRps > 10.0, "Throughput should exceed baseline 10 RPS on local hardware");
    }
}
