import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AssistantPage } from '../pages/AssistantPage';
import { ApiClient } from '../services/apiClient';
import { PageResponse, Project } from '../types';

const project: Project = {
  id: 'project-1',
  name: 'Payments',
  slug: 'payments',
  createdBy: 'user-1',
  userRole: 'EDITOR',
  endpointCount: 0,
  createdAt: '',
  updatedAt: '',
};

describe('Developer assistant page', () => {
  beforeEach(() => {
    sessionStorage.clear();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(ApiClient, 'listProjects').mockResolvedValue({
      content: [project],
    } as PageResponse<Project>);
    vi.spyOn(ApiClient, 'listEndpoints').mockResolvedValue({
      content: [],
    } as PageResponse<never>);
    vi.spyOn(ApiClient, 'getProjectIncidents').mockResolvedValue([]);
    vi.spyOn(ApiClient, 'listAssistantRunbooks').mockResolvedValue([]);
    vi.spyOn(ApiClient, 'createAssistantRunbook').mockResolvedValue({
      id: 'runbook-1',
      projectId: project.id,
      title: 'Retry guidance',
      content: 'Use bounded retries.',
      createdAt: '',
      updatedAt: '',
    });
  });

  it('requires explicit confirmation before saving a runbook', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const createRunbook = vi.spyOn(ApiClient, 'createAssistantRunbook');
    render(<AssistantPage />);

    await screen.findByText('Project runbooks');
    fireEvent.click(screen.getByRole('button', { name: 'Add project runbook' }));
    fireEvent.change(screen.getByPlaceholderText('Runbook title'), {
      target: { value: 'Retry guidance' },
    });
    fireEvent.change(screen.getByPlaceholderText('Operational steps and known signals…'), {
      target: { value: 'Use bounded retries.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save runbook (confirmation required)' }));

    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(createRunbook).not.toHaveBeenCalled();
  });
});
