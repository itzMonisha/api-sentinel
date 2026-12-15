import React, { useState, useEffect } from 'react';
import { NavigationTab } from './types';
import { Shell } from './components/layout/Shell';
import { DashboardPage } from './pages/DashboardPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { EndpointsPage } from './pages/EndpointsPage';
import { TestRunsPage } from './pages/TestRunsPage';
import { SecurityScansPage } from './pages/SecurityScansPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { SettingsPage } from './pages/SettingsPage';
import { AssistantPage } from './pages/AssistantPage';

const VALID_TABS: NavigationTab[] = [
  'dashboard',
  'projects',
  'endpoints',
  'test-runs',
  'security-scans',
  'incidents',
  'assistant',
  'settings'
];

const getInitialTab = (): NavigationTab => {
  if (typeof window !== 'undefined' && window.location.hash) {
    const rawHash = window.location.hash.replace(/^#\/?/, '').toLowerCase() as NavigationTab;
    if (VALID_TABS.includes(rawHash)) {
      return rawHash;
    }
  }
  return 'dashboard';
};

export const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<NavigationTab>(getInitialTab);
  const [activeProjectId, setActiveProjectId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const handleHashChange = () => {
      const rawHash = window.location.hash.replace(/^#\/?/, '').toLowerCase() as NavigationTab;
      if (VALID_TABS.includes(rawHash)) {
        setCurrentTab(rawHash);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleSelectTab = (tab: NavigationTab) => {
    setCurrentTab(tab);
    if (typeof window !== 'undefined') {
      window.location.hash = `#${tab}`;
    }
  };

  const handleNavigateToEndpoints = (projectId: string) => {
    setActiveProjectId(projectId);
    handleSelectTab('endpoints');
  };

  const renderContent = () => {
    switch (currentTab) {
      case 'dashboard':
        return <DashboardPage />;
      case 'projects':
        return <ProjectsPage onNavigateToEndpoints={handleNavigateToEndpoints} />;
      case 'endpoints':
        return <EndpointsPage initialProjectId={activeProjectId} />;
      case 'test-runs':
        return <TestRunsPage />;
      case 'security-scans':
        return <SecurityScansPage />;
      case 'incidents':
        return <IncidentsPage />;
      case 'assistant':
        return <AssistantPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <Shell currentTab={currentTab} onSelectTab={handleSelectTab}>
      {renderContent()}
    </Shell>
  );
};

export default App;
