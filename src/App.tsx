import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Menu, Plus, X } from 'lucide-react';
import { ApiError, api } from './api';
import { AuthView, type AuthMode } from './components/AuthView';
import { ListView } from './components/ListView';
import { Sidebar } from './components/Sidebar';
import { ThemeToggle } from './components/ThemeToggle';
import { useTheme } from './hooks/useTheme';
import type { TodoItem, TodoList, User } from './types';

function parseRoute(pathname: string): {
  kind: 'login' | 'signup' | 'home' | 'list';
  listId?: string;
} {
  if (pathname === '/login') return { kind: 'login' };
  if (pathname === '/signup') return { kind: 'signup' };
  const match = /^\/lists\/([^/]+)$/.exec(pathname);
  if (match) {
    try {
      return { kind: 'list', listId: decodeURIComponent(match[1]) };
    } catch {
      return { kind: 'home' };
    }
  }
  return { kind: 'home' };
}

function sortItems(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) => {
    if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
    if (a.position !== b.position) return a.position - b.position;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

function navigateTo(path: string, replace = false) {
  if (window.location.pathname === path) return;
  if (replace) {
    window.history.replaceState(null, '', path);
  } else {
    window.history.pushState(null, '', path);
  }
}

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>(() =>
    parseRoute(window.location.pathname).kind === 'signup' ? 'signup' : 'login',
  );

  const [lists, setLists] = useState<TodoList[]>([]);
  const [listsLoaded, setListsLoaded] = useState(false);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [items, setItems] = useState<TodoItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [notFoundList, setNotFoundList] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const announce = useCallback((message: string) => {
    setAnnouncement('');
    requestAnimationFrame(() => setAnnouncement(message));
  }, []);

  const clearSignedInState = useCallback(() => {
    setUser(null);
    setLists([]);
    setListsLoaded(false);
    setActiveListId(null);
    setItems([]);
    setNotFoundList(false);
    setWorkspaceError(null);
    setMobileMenuOpen(false);
  }, []);

  const handleSessionExpired = useCallback(() => {
    clearSignedInState();
    setAuthMode('login');
    navigateTo('/login', true);
    announce('Your session expired. Please log in again.');
  }, [clearSignedInState, announce]);

  const loadListDetail = useCallback(
    async (listId: string) => {
      setLoadingItems(true);
      setNotFoundList(false);
      setWorkspaceError(null);
      try {
        const data = await api.getList(listId);
        setItems(sortItems(data.items));
        setLists((prev) =>
          prev.map((l) => (l.id === data.list.id ? data.list : l)),
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleSessionExpired();
          return;
        }
        if (err instanceof ApiError && err.status === 404) {
          setItems([]);
          setNotFoundList(true);
          return;
        }
        setWorkspaceError(
          err instanceof Error ? err.message : 'Could not load list items.',
        );
      } finally {
        setLoadingItems(false);
      }
    },
    [handleSessionExpired],
  );

  const loadLists = useCallback(
    async (preferredListId?: string) => {
      setWorkspaceError(null);
      try {
        const data = await api.getLists();
        setLists(data.lists);
        setListsLoaded(true);

        const route = parseRoute(window.location.pathname);
        const requestedId =
          preferredListId ?? (route.kind === 'list' ? route.listId : undefined);

        if (requestedId) {
          setActiveListId(requestedId);
          navigateTo(`/lists/${encodeURIComponent(requestedId)}`, true);
          await loadListDetail(requestedId);
        } else if (data.lists.length > 0) {
          const firstId = data.lists[0].id;
          setActiveListId(firstId);
          navigateTo(`/lists/${encodeURIComponent(firstId)}`, true);
          await loadListDetail(firstId);
        } else {
          setActiveListId(null);
          setItems([]);
          navigateTo('/', true);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleSessionExpired();
          return;
        }
        setListsLoaded(true);
        setWorkspaceError(
          err instanceof Error ? err.message : 'Could not load your lists.',
        );
      }
    },
    [handleSessionExpired, loadListDetail],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { user: currentUser } = await api.getMe();
        if (!active) return;
        setUser(currentUser);
      } catch {
        if (!active) return;
        setUser(null);
        const route = parseRoute(window.location.pathname);
        if (route.kind === 'signup') {
          setAuthMode('signup');
        } else {
          setAuthMode('login');
          navigateTo('/login', true);
        }
      } finally {
        if (active) setAuthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user && !listsLoaded) {
      void loadLists();
    }
  }, [user, listsLoaded, loadLists]);

  useEffect(() => {
    const onPopState = () => {
      const route = parseRoute(window.location.pathname);
      if (!user) {
        if (route.kind === 'signup') setAuthMode('signup');
        else {
          setAuthMode('login');
          navigateTo('/login', true);
        }
        return;
      }

      if (route.kind === 'list' && route.listId) {
        setActiveListId(route.listId);
        void loadListDetail(route.listId);
      } else if (lists.length > 0) {
        const firstId = lists[0].id;
        setActiveListId(firstId);
        navigateTo(`/lists/${encodeURIComponent(firstId)}`, true);
        void loadListDetail(firstId);
      } else {
        setActiveListId(null);
        setItems([]);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user, lists, loadListDetail]);

  const handleModeChange = (mode: AuthMode) => {
    setAuthMode(mode);
    navigateTo(mode === 'signup' ? '/signup' : '/login', true);
  };

  const handleAuthenticated = (signedInUser: User) => {
    setUser(signedInUser);
    setListsLoaded(false);
    navigateTo('/', true);
    announce(`Signed in as ${signedInUser.email}.`);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Clear local state even if the network request fails.
    }
    clearSignedInState();
    setAuthMode('login');
    navigateTo('/login', true);
    announce('You have been logged out.');
  };

  const handleSelectList = (listId: string) => {
    setActiveListId(listId);
    navigateTo(`/lists/${encodeURIComponent(listId)}`);
    void loadListDetail(listId);
  };

  const handleCreateList = async (name: string) => {
    try {
      const { list } = await api.createList(name);
      setLists((prev) => [...prev, list]);
      setActiveListId(list.id);
      setItems([]);
      setNotFoundList(false);
      navigateTo(`/lists/${encodeURIComponent(list.id)}`);
      announce(`Created list "${list.name}".`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  };

  const handleRenameList = async (listId: string, name: string) => {
    try {
      const { list } = await api.renameList(listId, name);
      setLists((prev) => prev.map((l) => (l.id === list.id ? list : l)));
      announce(`Renamed list to "${list.name}".`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  };

  const handleDeleteList = async (listId: string) => {
    const deleted = lists.find((l) => l.id === listId);
    try {
      await api.deleteList(listId);
      const remaining = lists.filter((l) => l.id !== listId);
      setLists(remaining);
      announce(`Deleted list "${deleted?.name ?? 'list'}".`);

      if (remaining.length > 0) {
        const nextId = remaining[0].id;
        setActiveListId(nextId);
        navigateTo(`/lists/${encodeURIComponent(nextId)}`, true);
        await loadListDetail(nextId);
      } else {
        setActiveListId(null);
        setItems([]);
        setNotFoundList(false);
        navigateTo('/', true);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Could not delete list.',
      );
    }
  };

  const handleAddItem = async (
    listId: string,
    payload: { text: string; dueDate: string | null },
  ) => {
    try {
      const { item } = await api.createItem(listId, payload);
      setItems((prev) => sortItems([...prev, item]));
      setLists((prev) =>
        prev.map((l) =>
          l.id === listId
            ? { ...l, openCount: l.openCount + 1, totalCount: l.totalCount + 1 }
            : l,
        ),
      );
      announce(`Added "${item.text}".`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  };

  const handleToggleItem = async (item: TodoItem) => {
    const nextIsDone = !item.isDone;
    try {
      const { item: updated } = await api.updateItem(item.listId, item.id, {
        isDone: nextIsDone,
      });
      setItems((prev) =>
        sortItems(prev.map((existing) => (existing.id === updated.id ? updated : existing))),
      );
      setLists((prev) =>
        prev.map((l) =>
          l.id === item.listId
            ? { ...l, openCount: Math.max(0, l.openCount + (nextIsDone ? -1 : 1)) }
            : l,
        ),
      );
      announce(
        nextIsDone
          ? `Marked "${updated.text}" as done.`
          : `Marked "${updated.text}" as not done.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Could not update item.',
      );
    }
  };

  const handleUpdateItem = async (
    itemId: string,
    payload: { text: string; dueDate: string | null },
  ) => {
    if (!activeListId) return;
    try {
      const { item: updated } = await api.updateItem(activeListId, itemId, payload);
      setItems((prev) =>
        sortItems(prev.map((existing) => (existing.id === updated.id ? updated : existing))),
      );
      announce(`Updated "${updated.text}".`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  };

  const handleDeleteItem = async (item: TodoItem) => {
    try {
      await api.deleteItem(item.listId, item.id);
      setItems((prev) => prev.filter((existing) => existing.id !== item.id));
      setLists((prev) =>
        prev.map((l) =>
          l.id === item.listId
            ? {
                ...l,
                openCount: Math.max(0, l.openCount - (item.isDone ? 0 : 1)),
                totalCount: Math.max(0, l.totalCount - 1),
              }
            : l,
        ),
      );
      announce(`Deleted "${item.text}".`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Could not delete item.',
      );
    }
  };

  const handleReorderItems = async (listId: string, orderedIds: string[]) => {
    const previousItems = items;
    const positionMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    setItems((prev) =>
      sortItems(
        prev.map((item) =>
          positionMap.has(item.id)
            ? { ...item, position: positionMap.get(item.id)! }
            : item,
        ),
      ),
    );

    try {
      const data = await api.reorderItems(listId, orderedIds);
      setItems(sortItems(data.items));
      announce('Items reordered.');
    } catch (err) {
      setItems(previousItems);
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Could not save new order.',
      );
    }
  };

  if (!authChecked) {
    return (
      <div className="loading-screen" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <span>Loading Checkline…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>
        <AuthView
          mode={authMode}
          onModeChange={handleModeChange}
          onAuthenticated={handleAuthenticated}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </>
    );
  }

  const activeList = lists.find((l) => l.id === activeListId) ?? null;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <header className="mobile-header">
        <button
          type="button"
          className="icon-btn"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open lists sidebar"
          aria-expanded={mobileMenuOpen}
        >
          <Menu size={20} aria-hidden="true" />
        </button>
        <div className="brand-mark">
          <span className="brand-icon" aria-hidden="true">
            <Check size={16} strokeWidth={3} />
          </span>
          <span>Checkline</span>
        </div>
        <ThemeToggle theme={theme} onToggle={toggleTheme} />
      </header>

      <Sidebar
        user={user}
        lists={lists}
        activeListId={activeListId}
        isOpenMobile={mobileMenuOpen}
        theme={theme}
        onToggleTheme={toggleTheme}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectList={handleSelectList}
        onCreateList={handleCreateList}
        onLogout={handleLogout}
      />

      <main className="main-area" id="main-content">
        <div className="main-inner">
          {workspaceError && (
            <div className="alert-banner workspace-error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{workspaceError}</span>
              <button
                type="button"
                className="alert-banner-dismiss"
                aria-label="Dismiss error"
                onClick={() => setWorkspaceError(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          {!listsLoaded ? (
            <div className="loading-screen" style={{ minHeight: 240 }} role="status">
              <span className="spinner" aria-hidden="true" />
              <span>Loading your lists…</span>
            </div>
          ) : notFoundList ? (
            <div className="empty-panel">
              <h1>List not found</h1>
              <p>
                This list does not exist or belongs to another account.
              </p>
              {lists.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleSelectList(lists[0].id)}
                >
                  Go to {lists[0].name}
                </button>
              )}
            </div>
          ) : lists.length === 0 ? (
            <div className="empty-panel">
              <h1>Create your first list</h1>
              <p>
                Organize errands, work tasks, or projects into separate lists. Everything stays saved to your account.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  void handleCreateList('My Tasks');
                }}
              >
                <Plus size={16} aria-hidden="true" />
                <span>Create &ldquo;My Tasks&rdquo;</span>
              </button>
            </div>
          ) : activeList ? (
            loadingItems ? (
              <div className="loading-screen" style={{ minHeight: 240 }} role="status">
                <span className="spinner" aria-hidden="true" />
                <span>Loading items…</span>
              </div>
            ) : (
              <ListView
                list={activeList}
                items={items}
                onRenameList={handleRenameList}
                onDeleteList={handleDeleteList}
                onAddItem={handleAddItem}
                onToggleItem={handleToggleItem}
                onUpdateItem={handleUpdateItem}
                onDeleteItem={handleDeleteItem}
                onReorderItems={handleReorderItems}
              />
            )
          ) : null}
        </div>
      </main>
    </div>
  );
}
