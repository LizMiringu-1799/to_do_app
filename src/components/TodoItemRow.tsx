import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertCircle, Calendar, GripVertical, Pencil, Trash2 } from 'lucide-react';
import type { TodoItem } from '../types';
import { getDueMeta } from '../utils/dates';

interface TodoItemRowProps {
  item: TodoItem;
  onToggleDone: (item: TodoItem) => Promise<void>;
  onUpdate: (
    itemId: string,
    payload: { text: string; dueDate: string | null },
  ) => Promise<void>;
  onDelete: (item: TodoItem) => Promise<void>;
  isDragEnabled: boolean;
}

export function TodoItemRow({
  item,
  onToggleDone,
  onUpdate,
  onDelete,
  isDragEnabled,
}: TodoItemRowProps) {
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(item.text);
  const [draftDueDate, setDraftDueDate] = useState(item.dueDate ?? '');
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);

  const editInputRef = useRef<HTMLInputElement>(null);
  const editTextId = useId();
  const editDateId = useId();
  const editErrorId = useId();
  const checkboxId = useId();

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    disabled: editing || !isDragEnabled,
  });

  useEffect(() => {
    if (editing) {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }
  }, [editing]);

  const due = getDueMeta(item.dueDate, item.isDone);
  const isOverdue = due.status === 'overdue';

  const rowClasses = [
    'todo-item',
    item.isDone ? 'is-done' : '',
    isOverdue ? 'is-overdue' : '',
    isDragging ? 'is-dragging' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleStartEdit = () => {
    setDraftText(item.text);
    setDraftDueDate(item.dueDate ?? '');
    setEditError(null);
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setEditing(false);
    setEditError(null);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed) {
      setEditError('Item text cannot be empty.');
      editInputRef.current?.focus();
      return;
    }

    setSaving(true);
    setEditError(null);
    try {
      await onUpdate(item.id, {
        text: trimmed,
        dueDate: draftDueDate ? draftDueDate : null,
      });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not update item.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async () => {
    setBusy(true);
    try {
      await onToggleDone(item);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await onDelete(item);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li ref={setNodeRef} style={style} className={rowClasses}>
      <button
        type="button"
        className="drag-handle"
        aria-label={`Reorder "${item.text}"`}
        title="Drag or press Space and arrow keys to reorder"
        disabled={editing || !isDragEnabled}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} aria-hidden="true" />
      </button>

      {editing ? (
        <form
          className="item-edit-form"
          onSubmit={handleSaveEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              handleCancelEdit();
            }
          }}
          noValidate
        >
          <div className="item-edit-row">
            <label htmlFor={editTextId} className="sr-only">
              Edit item text
            </label>
            <input
              ref={editInputRef}
              id={editTextId}
              type="text"
              className="input"
              style={{ flex: 1, minWidth: 180 }}
              value={draftText}
              onChange={(e) => {
                setDraftText(e.target.value);
                if (editError) setEditError(null);
              }}
              maxLength={500}
              aria-invalid={Boolean(editError)}
              aria-describedby={editError ? editErrorId : undefined}
              disabled={saving}
            />
            <label htmlFor={editDateId} className="sr-only">
              Due date
            </label>
            <input
              id={editDateId}
              type="date"
              className="input date-input"
              value={draftDueDate}
              onChange={(e) => setDraftDueDate(e.target.value)}
              disabled={saving}
            />
          </div>
          {editError && (
            <p id={editErrorId} className="field-error" role="alert">
              {editError}
            </p>
          )}
          <div className="item-edit-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleCancelEdit}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <input
            id={checkboxId}
            type="checkbox"
            className="todo-checkbox"
            checked={item.isDone}
            onChange={handleToggle}
            disabled={busy}
            aria-label={
              item.isDone
                ? `Mark "${item.text}" as not done`
                : `Mark "${item.text}" as done`
            }
          />
          <div className="todo-body">
            <label htmlFor={checkboxId} className="todo-text">
              {item.text}
            </label>
            {due.status !== 'none' && (
              <div className="todo-meta">
                <span
                  className={`due-pill due-pill-${due.status}`}
                  aria-label={due.srLabel}
                >
                  {isOverdue ? (
                    <AlertCircle size={12} aria-hidden="true" />
                  ) : (
                    <Calendar size={12} aria-hidden="true" />
                  )}
                  <span aria-hidden="true">{due.label}</span>
                </span>
              </div>
            )}
          </div>
          <div className="todo-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={handleStartEdit}
              disabled={busy}
              aria-label={`Edit "${item.text}"`}
              title="Edit item"
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-danger"
              onClick={handleDelete}
              disabled={busy}
              aria-label={`Delete "${item.text}"`}
              title="Delete item"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </li>
  );
}
