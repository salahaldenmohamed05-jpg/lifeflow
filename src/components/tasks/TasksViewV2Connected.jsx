/**
 * TasksViewV2Connected — the v2 tasks screen wired to the app's real data layer.
 *
 * Uses the same endpoints and the same modals as TasksView.jsx:
 *   GET  /tasks/smart-view   (today scope)
 *   GET  /tasks/all          (all scope)
 *   PATCH /tasks/:id/complete
 *   PUT  /tasks/:id          (status back to pending, and edits)
 *   DELETE /tasks/:id
 *   POST /tasks              (AddTaskModal)
 *
 * The screen itself stays props-only; this file is the only place that knows
 * about react-query, the API and toasts.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { taskAPI } from '../../utils/api';
import useSyncStore from '../../store/syncStore';
import TasksViewV2 from './TasksViewV2';
import { AddTaskModal, EditTaskModal } from './TasksView';

const flatten = (d) => [
  ...(d?.overdue || []),
  ...(d?.today || []),
  ...(d?.upcoming || []),
  ...(d?.noDueDate || d?.no_due_date || []),
  ...(d?.completed || []),
];

export default function TasksViewV2Connected(props) {
  const [scope, setScope] = useState('today');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState(null);
  const queryClient = useQueryClient();
  const { invalidateAll, recordAction } = useSyncStore();

  const smart = useQuery({
    queryKey: ['tasks-smart-view'],
    queryFn: () => taskAPI.getSmartView(),
    refetchInterval: 30000,
    select: (res) => {
      const d = res?.data?.data || res?.data || {};
      return {
        overdue: d.overdue || [],
        today: d.today || [],
        upcoming: d.upcoming || [],
        completed: d.completed || [],
      };
    },
  });

  const all = useQuery({
    queryKey: ['tasks-all'],
    queryFn: () => taskAPI.getAllTasks(),
    refetchInterval: 60000,
    enabled: scope === 'all',
    select: (res) => {
      const d = res?.data?.data || res?.data || {};
      return {
        overdue: d.overdue || [],
        today: d.today || [],
        upcoming: d.upcoming || [],
        noDueDate: d.no_due_date || [],
        completed: d.completed || [],
      };
    },
  });

  const active = scope === 'all' ? all : smart;
  const tasks = active.data ? flatten(active.data) : undefined;

  const complete = useMutation({
    mutationFn: (id) => taskAPI.completeTask(id),
    onSuccess: () => {
      invalidateAll();
      recordAction('task_completed');
      toast.success('أحسنت');
    },
    onError: () => toast.error('فشل في إتمام المهمة'),
  });

  const uncomplete = useMutation({
    mutationFn: (id) => taskAPI.updateTask(id, { status: 'pending' }),
    onSuccess: () => {
      invalidateAll();
      recordAction('task_updated');
    },
    onError: () => toast.error('فشل في إرجاع المهمة'),
  });

  const remove = useMutation({
    mutationFn: (id) => taskAPI.deleteTask(id),
    onSuccess: () => {
      invalidateAll();
      recordAction('task_deleted');
      toast.success('تم حذف المهمة');
    },
    onError: () => toast.error('فشل في الحذف'),
  });

  const update = useMutation({
    mutationFn: ({ id, data }) => taskAPI.updateTask(id, data),
    onSuccess: () => {
      invalidateAll();
      recordAction('task_updated');
      toast.success('تم تعديل المهمة');
      setEditing(null);
    },
    onError: (e) => toast.error(e?.message || 'فشل في التعديل'),
  });

  const create = useMutation({
    mutationFn: (data) => taskAPI.createTask(data),
    onSuccess: () => {
      invalidateAll();
      recordAction('task_created');
      toast.success('تم إنشاء المهمة');
      setShowAdd(false);
    },
    onError: (e) => toast.error(e?.message || 'فشل في الإنشاء'),
  });

  return (
    <>
      <TasksViewV2
        {...props}
        tasks={tasks}
        isLoading={active.isLoading}
        onScopeChange={setScope}
        onAddTask={() => setShowAdd(true)}
        onEditTask={(t) => setEditing(t)}
        onCompleteTask={(t) => complete.mutate(t.id)}
        onUncompleteTask={(t) => uncomplete.mutate(t.id)}
        onDeleteTask={(t) => remove.mutate(t.id)}
      />

      <AddTaskModal
        isOpen={showAdd}
        onClose={() => setShowAdd(false)}
        onSubmit={(data) => create.mutate(data)}
        isPending={create.isPending}
      />

      <EditTaskModal
        isOpen={!!editing}
        onClose={() => setEditing(null)}
        task={editing}
        onSubmit={(data) => update.mutate({ id: editing?.id, data })}
        isPending={update.isPending}
      />
    </>
  );
}
