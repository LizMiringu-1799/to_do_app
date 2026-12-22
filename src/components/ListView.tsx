import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { TodoItem, TodoList } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { TodoItemRow } from './TodoItemRow';

interface ListViewProps {
  list: TodoList;
  items: TodoItem[];
  onRenameList: (listId: string, name: string) => Promise<void>;
  onDeleteList: (listId: string) => Promise<void>;
  onAddItem: (
    listId: string,
    payload: { text: string; dueDate: string | null },
  ) => Promise<void>;
  onToggleItem: (item: TodoItem) => Promise<void>;
  onUpdateItem: (
    itemId: string,
    payload: { text: string; dueDate: string | null },
  ) => Promise<void>;
  onDeleteItem: (item: TodoItem) => Promise<void>;
  onReorderItems: (listId: string, orderedIds: string[]) => Promise<void>;
}

export function ListView({
  list,
  items,
  onRenameList,
  onDeleteList,
  onAddItem,
  onToggleItem,
  onUpdateItem,
  onDeleteItem,
  onReorderItems,
}: ListViewProps) {
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(list.name);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingRename, setSavingRename] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deletingList, setDeletingList] = useState(false);

  const [newText, setNewText] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const renameInputRef = useRef<HTMLInputElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const renameInputId = useId();
  const renameErrorId = useId();
  const newItemTextId = useId();
  const newItemDateId = useId();
  const newItemErrorId = useId();

  useEffect(() => {
    setRenaming(false);
    setDraftName(list.name);
    setRenameError(null);
    setConfirmOpen(false);
    setNewText('');
    setNewDueDate('');
    setAddError(null);
  }, [list.id]);

  useEffect(() => {
    if (renaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renaming]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const openItems = items.filter((item) => !item.isDone);
  const doneItems = items.filter((item) => item.isDone);

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) {
      setRenameError('List name cannot be empty.');
      renameInputRef.current?.focus();
      return;
    }

    setSavingRename(true);
    setRenameError(null);
    try {
      await onRenameList(list.id, trimmed);
      setRenaming(false);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : 'Could not rename list.');
    } finally {
      setSavingRename(false);
    }
  };

  const handleConfirmDelete = async () => {
    setDeletingList(true);
    try {
      await onDeleteList(list.id);
      setConfirmOpen(false);
    } finally {
      setDeletingList(false);
    }
  };

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) {
      setAddError('Enter a task description.');
      addInputRef.current?.focus();
      return;
    }

    setAdding(true);
    setAddError(null);
    try {
      await onAddItem(list.id, {
        text: trimmed,
        dueDate: newDueDate ? newDueDate : null,
      });
      setNewText('');
      setNewDueDate('');
      addInputRef.current?.focus();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Could not add item.');
    } finally {
      setAdding(false);
    }
  };

  const handleGroupDragEnd = (group: TodoItem[]) => async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = group.findIndex((item) => item.id === active.id);
    const newIndex = group.findIndex((item) => item.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(group, oldIndex, newIndex);
    await onReorderItems(
      list.id,
      reordered.map((item) => item.id),
    );
  };

  const buildAnnouncements = (group: TodoItem[]) => {
    const textFor = (id: string | number) =>
      group.find((i) => i.id === id)?.text ?? 'item';
    const posFor = (id: string | number) =>
      group.findIndex((i) => i.id === id) + 1;

    return {
      onDragStart({ active }: { active: { id: string | number } }) {
        return `Picked up "${textFor(active.id)}", position ${posFor(active.id)} of ${group.length}.`;
      },
      onDragOver({
        active,
        over,
      }: {
        active: { id: string | number };
        over: { id: string | number } | null;
      }) {
        if (!over) return undefined;
        return `"${textFor(active.id)}" moved over position ${posFor(over.id)} of ${group.length}.`;
      },
      onDragEnd({
        active,
        over,
      }: {
        active: { id: string | number };
        over: { id: string | number } | null;
      }) {
        if (!over) return `Dropped "${textFor(active.id)}".`;
        return `Dropped "${textFor(active.id)}" at position ${posFor(over.id)} of ${group.length}.`;
      },
      onDragCancel({ active }: { active: { id: string | number } }) {
        return `Reordering cancelled. "${textFor(active.id)}" returned to position ${posFor(active.id)}.`;
      },
    };
  };

  const openSummary =
    openItems.length === 1 ? '1 open' : `${openItems.length} open`;
  const doneSummary =
    doneItems.length === 1 ? '1 done' : `${doneItems.length} done`;

  return (
    <section aria-labelledby="active-list-heading">
      <header className="list-header">
        <div className="list-title-block">
          {renaming ? (
            <form
              className="rename-form"
              onSubmit={handleRenameSubmit}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setRenaming(false);
                  setDraftName(list.name);
                  setRenameError(null);
                }
              }}
              noValidate
            >
              <div className="rename-input-wrap">
                <label htmlFor={renameInputId} className="sr-only">
                  Rename list
                </label>
                <input
                  ref={renameInputRef}
                  id={renameInputId}
                  type="text"
                  className="input"
                  value={draftName}
                  onChange={(e) => {
                    setDraftName(e.target.value);
                    if (renameError) setRenameError(null);
                  }}
                  maxLength={100}
                  aria-invalid={Boolean(renameError)}
                  aria-describedby={renameError ? renameErrorId : undefined}
                  disabled={savingRename}
                />
                {renameError && (
                  <p id={renameErrorId} className="field-error" role="alert">
                    {renameError}
                  </p>
                )}
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingRename}
              >
                {savingRename ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setRenaming(false);
                  setDraftName(list.name);
                  setRenameError(null);
                }}
                disabled={savingRename}
              >
                Cancel
              </button>
            </form>
          ) : (
            <>
              <h1 id="active-list-heading" className="list-title">
                {list.name}
              </h1>
              <p className="list-meta">
                {openSummary}
                {doneItems.length > 0 ? ` · ${doneSummary}` : ''}
              </p>
            </>
          )}
        </div>

        {!renaming && (
          <div className="list-header-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDraftName(list.name);
                setRenameError(null);
                setRenaming(true);
              }}
              aria-label={`Rename list "${list.name}"`}
            >
              <Pencil size={15} aria-hidden="true" />
              <span>Rename</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost-danger"
              onClick={() => setConfirmOpen(true)}
              aria-label={`Delete list "${list.name}"`}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>
        )}
      </header>

      <form className="add-item-form" onSubmit={handleAddSubmit} noValidate>
        <div className="add-item-text-wrap">
          <label htmlFor={newItemTextId} className="sr-only">
            New item description
          </label>
          <input
            ref={addInputRef}
            id={newItemTextId}
            type="text"
            className="input"
            value={newText}
            onChange={(e) => {
              setNewText(e.target.value);
              if (addError) setAddError(null);
            }}
            maxLength={500}
            placeholder="Add a new item…"
            aria-invalid={Boolean(addError)}
            aria-describedby={addError ? newItemErrorId : undefined}
            disabled={adding}
          />
          {addError && (
            <p id={newItemErrorId} className="field-error" role="alert">
              {addError}
            </p>
          )}
        </div>

        <div className="add-item-controls">
          <label htmlFor={newItemDateId} className="sr-only">
            Due date (optional)
          </label>
          <input
            id={newItemDateId}
            type="date"
            className="input date-input"
            value={newDueDate}
            onChange={(e) => setNewDueDate(e.target.value)}
            aria-label="Due date"
            disabled={adding}
          />
          <button type="submit" className="btn btn-primary" disabled={adding}>
            <Plus size={16} aria-hidden="true" />
            <span>{adding ? 'Adding…' : 'Add'}</span>
          </button>
        </div>
      </form>

      {items.length === 0 ? (
        <div className="empty-panel">
          <h2>This list is empty</h2>
          <p>Add your first task above. You can also set a due date to keep track of deadlines.</p>
        </div>
      ) : (
        <>
          <div className="items-section">
            <h2 className="section-heading">
              <span>Open ({openItems.length})</span>
              {openItems.length > 1 && (
                <span className="drag-hint">Drag handle or Space + arrows to reorder</span>
              )}
            </h2>
            {openItems.length === 0 ? (
              <p className="field-hint">All items in this list are complete.</p>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleGroupDragEnd(openItems)}
                accessibility={{
                  announcements: buildAnnouncements(openItems),
                  screenReaderInstructions: {
                    draggable:
                      'Press Space or Enter to pick up an item, Arrow keys to move it, and Space or Enter to drop it.',
                  },
                }}
              >
                <SortableContext
                  items={openItems.map((item) => item.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ul className="items-list" aria-label="Open items">
                    {openItems.map((item) => (
                      <TodoItemRow
                        key={item.id}
                        item={item}
                        onToggleDone={onToggleItem}
                        onUpdate={onUpdateItem}
                        onDelete={onDeleteItem}
                        isDragEnabled={openItems.length > 1}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            )}
          </div>

          {doneItems.length > 0 && (
            <div className="items-section">
              <h2 className="section-heading">
                <span>Completed ({doneItems.length})</span>
              </h2>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleGroupDragEnd(doneItems)}
                accessibility={{
                  announcements: buildAnnouncements(doneItems),
                }}
              >
                <SortableContext
                  items={doneItems.map((item) => item.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ul className="items-list" aria-label="Completed items">
                    {doneItems.map((item) => (
                      <TodoItemRow
                        key={item.id}
                        item={item}
                        onToggleDone={onToggleItem}
                        onUpdate={onUpdateItem}
                        onDelete={onDeleteItem}
                        isDragEnabled={doneItems.length > 1}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={confirmOpen}
        title={`Delete "${list.name}"?`}
        description={`This will permanently delete "${list.name}" and its ${items.length} ${items.length === 1 ? 'item' : 'items'}. This cannot be undone.`}
        confirmLabel={deletingList ? 'Deleting…' : 'Delete list'}
        isBusy={deletingList}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </section>
  );
}
