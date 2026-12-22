import type { ApiErrorBody, ApiErrorDetail, TodoItem, TodoList, User } from './types';

export class ApiError extends Error {
  status: number;
  code: string;
  details: ApiErrorDetail[];

  constructor(
    status: number,
    code: string,
    message: string,
    details: ApiErrorDetail[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const body = (data ?? {}) as ApiErrorBody;
    throw new ApiError(
      response.status,
      body.error?.code ?? 'request_failed',
      body.error?.message ?? 'Something went wrong. Please try again.',
      body.error?.details ?? [],
    );
  }

  return data as T;
}

export const api = {
  getMe() {
    return request<{ user: User }>('/api/auth/me');
  },
  signup(email: string, password: string) {
    return request<{ user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  login(email: string, password: string) {
    return request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  logout() {
    return request<void>('/api/auth/logout', { method: 'POST' });
  },
  getLists() {
    return request<{ lists: TodoList[] }>('/api/lists');
  },
  createList(name: string) {
    return request<{ list: TodoList }>('/api/lists', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },
  getList(listId: string) {
    return request<{ list: TodoList; items: TodoItem[] }>(
      `/api/lists/${encodeURIComponent(listId)}`,
    );
  },
  renameList(listId: string, name: string) {
    return request<{ list: TodoList }>(
      `/api/lists/${encodeURIComponent(listId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      },
    );
  },
  deleteList(listId: string) {
    return request<void>(`/api/lists/${encodeURIComponent(listId)}`, {
      method: 'DELETE',
    });
  },
  createItem(listId: string, payload: { text: string; dueDate: string | null }) {
    return request<{ item: TodoItem }>(
      `/api/lists/${encodeURIComponent(listId)}/items`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },
  updateItem(
    listId: string,
    itemId: string,
    payload: { text?: string; isDone?: boolean; dueDate?: string | null },
  ) {
    return request<{ item: TodoItem }>(
      `/api/lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
  },
  deleteItem(listId: string, itemId: string) {
    return request<void>(
      `/api/lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' },
    );
  },
  reorderItems(listId: string, itemIds: string[]) {
    return request<{ items: TodoItem[] }>(
      `/api/lists/${encodeURIComponent(listId)}/items/reorder`,
      {
        method: 'PUT',
        body: JSON.stringify({ itemIds }),
      },
    );
  },
};
