/**
 * GoalsViewV2Connected — the v2 goals screen on the app's real data layer.
 *
 * Same endpoints and the same modal as GoalsView.jsx:
 *   GET    /goals
 *   POST   /goals            (GoalModal, create)
 *   PUT    /goals/:id        (GoalModal, edit)
 *   DELETE /goals/:id
 *
 * Progress is computed the same way GoalsView computes it: from the tasks and
 * habits linked to the goal, falling back to the stored progress when nothing
 * is linked.
 */

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { goalsAPI, taskAPI, habitAPI } from '../../utils/api';
import useSyncStore from '../../store/syncStore';
import GoalsViewV2 from './GoalsViewV2';
import { GoalModal } from './GoalsView';

export default function GoalsViewV2Connected(props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const queryClient = useQueryClient();
  const { invalidateAll } = useSyncStore();

  const { data: goals, isLoading } = useQuery({
    queryKey: ['goals'],
    queryFn: () => goalsAPI.getGoals(),
    refetchInterval: 60000,
    select: (res) => {
      const d = res?.data?.data || res?.data || {};
      if (Array.isArray(d)) return d;
      return d.activeGoals || d.goals || [];
    },
  });

  const { data: tasks } = useQuery({
    queryKey: ['tasks'],
    queryFn: () => taskAPI.getTasks(),
    select: (res) => {
      const d = res?.data?.data || res?.data || {};
      return Array.isArray(d) ? d : d.tasks || [];
    },
  });

  const { data: habits } = useQuery({
    queryKey: ['habits-today'],
    queryFn: () => habitAPI.getTodaySummary(),
    select: (res) => {
      const d = res?.data?.data || res?.data || {};
      const list = Array.isArray(d.habits) ? d.habits : Array.isArray(d) ? d : [];
      return list;
    },
  });

  const withProgress = useMemo(() => {
    const list = goals || [];
    const allTasks = tasks || [];
    const allHabits = habits || [];
    return list.map((g) => {
      const linkedTaskIds = new Set((g.linked_task_ids || []).map(String));
      const linkedHabitIds = new Set((g.linked_habit_ids || []).map(String));
      const linkedTasks = allTasks.filter((t) => linkedTaskIds.has(String(t.id)));
      const linkedHabits = allHabits.filter((h) => linkedHabitIds.has(String(h.id)));
      const total = linkedTasks.length + linkedHabits.length;
      const completed =
        linkedTasks.filter((t) => t.status === 'completed').length +
        linkedHabits.filter((h) => h.completed_today).length;
      return {
        ...g,
        linked_tasks: linkedTasks,
        linked_habits: linkedHabits,
        progress: total > 0 ? Math.round((completed / total) * 100) : g.progress || 0,
      };
    });
  }, [goals, tasks, habits]);

  const create = useMutation({
    mutationFn: (data) => goalsAPI.createGoal(data),
    onSuccess: () => {
      invalidateAll();
      toast.success('تم إنشاء الهدف');
      setShowModal(false);
    },
    onError: (e) => toast.error(e?.message || 'فشل في إنشاء الهدف'),
  });

  const update = useMutation({
    mutationFn: ({ id, data }) => goalsAPI.updateGoal(id, data),
    onSuccess: () => {
      invalidateAll();
      toast.success('تم تعديل الهدف');
      setShowModal(false);
      setEditing(null);
    },
    onError: (e) => toast.error(e?.message || 'فشل في التعديل'),
  });

  const remove = useMutation({
    mutationFn: (id) => goalsAPI.deleteGoal(id),
    onSuccess: () => {
      invalidateAll();
      toast.success('تم حذف الهدف');
    },
    onError: () => toast.error('فشل في الحذف'),
  });

  const handleSave = (data) => {
    if (editing?.id) update.mutate({ id: editing.id, data });
    else create.mutate(data);
  };

  return (
    <>
      <GoalsViewV2
        {...props}
        goals={withProgress}
        isLoading={isLoading}
        onAddGoal={() => {
          setEditing(null);
          setShowModal(true);
        }}
        onEditGoal={(goal) => {
          setEditing(goal);
          setShowModal(true);
        }}
        onDeleteGoal={(goal) => remove.mutate(goal.id)}
      />

      <GoalModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setEditing(null);
        }}
        onSubmit={handleSave}
        isPending={create.isPending || update.isPending}
        goal={editing}
        tasks={tasks || []}
        habits={habits || []}
      />
    </>
  );
}
