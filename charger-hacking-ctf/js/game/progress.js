// Goal bookkeeping: stamp goals once, notify the player, detect the end of the game.
import { store } from '../core/store.js';
import { emit } from '../core/events.js';
import { sound } from '../core/sound.js';
import { t } from '../core/i18n.js';
import { toast } from '../ui/toast.js';
import { GOAL_ORDER } from './hints.js';

export function completeGoal(goal) {
  const s = store.state;
  if (!s.startedAt || s.finishedAt || s.goals[goal]) return;
  store.update((st) => { st.goals[goal] = Date.now(); });
  sound.goal();
  const n = GOAL_ORDER.indexOf(goal) + 1;
  toast(`✔ ${t('goal.done', { n })} — ${t(`goal.${goal}.title`)}`, 'success', 5000);
  emit('goal:complete', goal);
}

export function setFlag(name, value = true) {
  if (store.state.flags[name] === value) return;
  store.update((st) => { st.flags[name] = value; });
}

export function finishGame() {
  if (store.state.finishedAt) return;
  completeGoal('disable');
  store.update((st) => { st.finishedAt = Date.now(); });
  emit('game:finished');
}
