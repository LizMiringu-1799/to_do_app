import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, LogOut, Plus, X } from 'lucide-react';
import type { Theme } from '../hooks/useTheme';
import type { TodoList, User } from '../types';
import { ThemeToggle } from './ThemeToggle';

interface SidebarProps {
  user: User;
  lists: TodoList[];
  activeListId: string | null;
  isOpenMobile: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  onCloseMobile: () => void;
  onSelectList: (listId: string) => void;
  onCreateList: (name: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function Sidebar({
  user,
  lists,
  activeListId,
  isOpenMobile,
  theme,
  onToggleTheme,
  onCloseMobile,
  onSelectList,
  onCreateList,
  onLogout,
}: SidebarProps) {
  const [creating, setCreating] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    if (creating) {
      inputRef.current?.focus();
    }
  }, [creating]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) {
      setError('Enter a name for your list.');
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onCreateList(trimmed);
      setNewListName('');
      setCreating(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create list.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    setCreating(false);
    setNewListName('');
    setError(null);
  };

  const handleLogoutClick = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <>
      {isOpenMobile && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`sidebar${isOpenMobile ? ' is-open' : ''}`}
        aria-label="Lists navigation"
      >
        <div className="sidebar-header">
          <div className="brand-mark">
            <span className="brand-icon" aria-hidden="true">
              <Check size={17} strokeWidth={3} />
            </span>
            <span>Checkline</span>
          </div>
          <div className="sidebar-header-actions">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button
              type="button"
              className="icon-btn sidebar-close-btn"
              onClick={onCloseMobile}
              aria-label="Close lists sidebar"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Your lists">
          <div className="sidebar-section-label">
            <span>My Lists</span>
          </div>

          {lists.length === 0 ? (
            <p className="sidebar-empty">No lists yet. Create one to get started.</p>
          ) : (
            <ul className="list-nav">
              {lists.map((list) => {
                const isActive = list.id === activeListId;
                const openLabel =
                  list.openCount === 1
                    ? '1 open item'
                    : `${list.openCount} open items`;
                return (
                  <li key={list.id}>
                    <button
                      type="button"
                      className="list-nav-btn"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        onSelectList(list.id);
                        onCloseMobile();
                      }}
                    >
                      <span className="list-nav-name">{list.name}</span>
                      <span className="count-badge" aria-label={openLabel}>
                        {list.openCount}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {creating ? (
            <form
              className="new-list-form"
              onSubmit={handleSubmit}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  handleCancel();
                }
              }}
              noValidate
            >
              <label htmlFor={inputId} className="sr-only">
                New list name
              </label>
              <input
                ref={inputRef}
                id={inputId}
                type="text"
                className="input"
                value={newListName}
                onChange={(e) => {
                  setNewListName(e.target.value);
                  if (error) setError(null);
                }}
                maxLength={100}
                placeholder="List name"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? errorId : undefined}
                disabled={submitting}
              />
              {error && (
                <p id={errorId} className="field-error" role="alert">
                  {error}
                </p>
              )}
              <div className="new-list-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  {submitting ? 'Creating…' : 'Create'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={handleCancel}
                  disabled={submitting}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="btn btn-ghost new-list-trigger"
              onClick={() => setCreating(true)}
            >
              <Plus size={16} aria-hidden="true" />
              <span>New list</span>
            </button>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip" title={user.email}>
            <span className="user-avatar" aria-hidden="true">
              {user.email.slice(0, 1)}
            </span>
            <span className="user-email">{user.email}</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleLogoutClick}
            disabled={loggingOut}
            aria-label="Log out"
            title="Log out"
            style={{ padding: '0 10px', minHeight: 34 }}
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
