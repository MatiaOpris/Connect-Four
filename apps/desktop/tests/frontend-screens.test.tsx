import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { GameSession } from '@shared/game-types';
import { AppRoutes } from '@/AppRouter';
import { type AppBackendGateway, GatewayProvider } from '@/lib/backend-types';
import { createInMemoryTestGateway } from '@/lib/mock-gateway';

function renderWithGateway(gateway: AppBackendGateway, initialEntries = ['/dashboard']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <GatewayProvider gateway={gateway}>
        <MemoryRouter initialEntries={initialEntries}>
          <AppRoutes />
        </MemoryRouter>
      </GatewayProvider>
    </QueryClientProvider>,
  );
}

describe('Frontend screens: Auth, Dashboard, Difficulty Setup, Gameplay, and XSS safety', () => {
  it('validates login and registration inputs and completes sign-in flow', async () => {
    const user = userEvent.setup();
    const gateway = createInMemoryTestGateway({ initialUser: null });
    renderWithGateway(gateway, ['/auth']);

    expect(await screen.findByText('Welcome back')).toBeInTheDocument();

    // Submit empty sign-in form -> validation errors appear
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();

    // Wrong password displays server error alert
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login credentials');

    // Switch to registration and verify password strength validation
    await user.click(screen.getByRole('button', { name: /Create an account/i }));
    expect(await screen.findByText('Create player profile')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Username'), 'a!');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(
      await screen.findByText('Username must be at least 3 characters'),
    ).toBeInTheDocument();

    // Switch back and sign in with valid credentials
    await user.click(screen.getByRole('button', { name: /Sign in instead/i }));
    await user.type(await screen.findByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'ValidPass123');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(await screen.findByText(/Welcome back,/i)).toBeInTheDocument();
  });

  it('displays accurate dashboard statistics and recent match history', async () => {
    const seededGames: GameSession[] = [
      {
        id: 'aaaaaaaa-0000-4000-8000-000000000001',
        userId: '11111111-1111-4111-8111-111111111111',
        difficulty: 'godlike',
        status: 'completed',
        result: 'user_win',
        board: Array.from({ length: 6 }, () => Array(7).fill(0)),
        moves: [{ ply: 1, player: 1, column: 4, row: 6 }],
        winningCells: [],
        startedAt: '2026-12-03T10:00:00Z',
        completedAt: '2026-12-03T10:04:00Z',
      },
      {
        id: 'aaaaaaaa-0000-4000-8000-000000000002',
        userId: '11111111-1111-4111-8111-111111111111',
        difficulty: 'hard',
        status: 'abandoned',
        result: null,
        board: Array.from({ length: 6 }, () => Array(7).fill(0)),
        moves: [{ ply: 1, player: 1, column: 2, row: 6 }],
        winningCells: [],
        startedAt: '2026-12-03T11:00:00Z',
        completedAt: '2026-12-03T11:01:00Z',
      },
    ];

    const gateway = createInMemoryTestGateway({
      initialUsername: 'Matia_Pro',
      initialGames: seededGames,
    });
    renderWithGateway(gateway, ['/dashboard']);

    expect(await screen.findAllByText('Matia_Pro')).not.toHaveLength(0);
    expect(await screen.findAllByText('50.0%')).not.toHaveLength(0);
    expect(screen.getByText('Forfeit (Loss)')).toBeInTheDocument();
    expect(screen.getByText('Victory')).toBeInTheDocument();
  });

  it('selects difficulty, plays moves on the board, detects victory, and shows game-over dialog', async () => {
    const user = userEvent.setup();
    const gateway = createInMemoryTestGateway();
    renderWithGateway(gateway, ['/dashboard']);

    await user.click(await screen.findByTestId('dashboard-play-btn'));
    expect(await screen.findByText('Select AI Difficulty')).toBeInTheDocument();

    await user.click(screen.getByTestId('difficulty-card-godlike'));
    await user.click(screen.getByTestId('launch-match-btn'));

    expect(await screen.findByText('Opponent: Godlike')).toBeInTheDocument();

    // Connect four horizontally across columns 1, 2, 3, 4 on bottom row
    for (const col of [1, 2, 3, 4]) {
      const btn = await screen.findByTestId(`column-btn-${col}`);
      await user.click(btn);
      if (col < 4) {
        await waitFor(() =>
          expect(screen.getByText(`#${col * 2}`)).toBeInTheDocument(),
        );
      }
    }

    const dialog = await screen.findByTestId('game-over-dialog');
    expect(dialog).toHaveTextContent('Victory! Four in a Row!');
  });

  it('renders XSS-like strings safely as escaped text without injecting DOM elements', async () => {
    const xssPayload = '<img src=x onerror=alert(1)><script>window.__xss=1</script>';
    const gateway = createInMemoryTestGateway({ initialUsername: xssPayload });
    const { container } = renderWithGateway(gateway, ['/dashboard']);

    expect(await screen.findAllByText(xssPayload)).not.toHaveLength(0);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img[src="x"]')).toBeNull();
  });
});
