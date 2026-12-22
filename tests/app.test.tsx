// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import type { TodoItem, TodoList, User } from '../src/types';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Checkline UI', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
    document.documentElement.setAttribute('data-theme', 'light');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('redirects signed-out visitors to login and shows clear validation errors', async () => {
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url === '/api/auth/me') {
        return jsonResponse({ error: { code: 'unauthorized', message: 'Not signed in.' } }, 401);
      }
      if (url === '/api/auth/login') {
        return jsonResponse(
          { error: { code: 'invalid_credentials', message: 'Invalid email/username or password.' } },
          401,
        );
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole('heading', { name: /sign in to checkline/i });
    expect(window.location.pathname).toBe('/login');

    // Empty fields
    await user.click(screen.getByRole('button', { name: /^log in$/i }));
    expect(await screen.findByText(/email or username is required/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();

    // Wrong credentials
    await user.type(screen.getByLabelText(/email or username/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'wrongpassword');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));
    expect(
      await screen.findByText(/invalid email\/username or password/i),
    ).toBeInTheDocument();
  });

  it('supports dark mode toggle and persists preference', async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({ error: { code: 'unauthorized', message: 'Not signed in.' } }, 401),
    );

    const user = userEvent.setup();
    render(<App />);

    const toggle = await screen.findByRole('button', {
      name: /switch to dark mode/i,
    });
    await user.click(toggle);

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('checkline-theme')).toBe('dark');
    expect(
      screen.getByRole('button', { name: /switch to light mode/i }),
    ).toBeInTheDocument();
  });

  it('manages lists, overdue due dates, done toggling, and delete confirmation', async () => {
    const signedInUser: User = {
      id: 'u1',
      email: 'alice@example.com',
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    let lists: TodoList[] = [
      {
        id: 'l1',
        name: 'Work',
        position: 0,
        openCount: 1,
        totalCount: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];
    let items: TodoItem[] = [
      {
        id: 'i1',
        listId: 'l1',
        text: 'Send invoice',
        isDone: false,
        dueDate: '2020-01-01',
        position: 0,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url === '/api/auth/me') return jsonResponse({ user: signedInUser });
      if (url === '/api/lists' && method === 'GET') return jsonResponse({ lists });
      if (url === '/api/lists/l1' && method === 'GET') {
        return jsonResponse({ list: lists[0], items });
      }
      if (url === '/api/lists/l1/items' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        const created: TodoItem = {
          id: 'i2',
          listId: 'l1',
          text: body.text,
          isDone: false,
          dueDate: body.dueDate,
          position: items.length,
          createdAt: '2026-12-22T00:00:00.000Z',
          updatedAt: '2026-12-22T00:00:00.000Z',
        };
        items = [...items, created];
        lists = [{ ...lists[0], openCount: 2, totalCount: 2 }];
        return jsonResponse({ item: created }, 201);
      }
      if (url === '/api/lists/l1/items/i1' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body));
        items = items.map((item) =>
          item.id === 'i1' ? { ...item, ...body } : item,
        );
        return jsonResponse({ item: items.find((i) => i.id === 'i1') });
      }
      if (url === '/api/lists/l1' && method === 'DELETE') {
        lists = [];
        items = [];
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ error: { message: 'Not found' } }, 404);
    });

    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Work' }),
    ).toBeInTheDocument();

    // Overdue item is clearly highlighted with accessible overdue label
    expect(screen.getByText('Send invoice')).toBeInTheDocument();
    expect(screen.getByLabelText(/overdue by/i)).toBeInTheDocument();

    // Add a new item
    await user.type(screen.getByLabelText(/new item description/i), 'Review PR');
    await user.click(screen.getByRole('button', { name: /^add$/i }));
    expect(await screen.findByText('Review PR')).toBeInTheDocument();

    // Mark overdue item done -> moves to Completed section
    await user.click(
      screen.getByRole('checkbox', { name: /mark "send invoice" as done/i }),
    );
    const completedList = await screen.findByRole('list', { name: /completed items/i });
    expect(within(completedList).getByText('Send invoice')).toBeInTheDocument();

    // Delete list requires confirmation modal
    await user.click(screen.getByRole('button', { name: /delete list "work"/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/permanently delete "work"/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /delete list/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /create your first list/i }),
      ).toBeInTheDocument();
    });
  });
});
