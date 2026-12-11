// Goal bookkeeping: stamp goals once, notify the player, detect the end of the game.
import { store } from '../core/store.js';
import { emit } from '../core/events.js';
import { sound } from '../core/sound.js';
import { t, tm } from '../core/i18n.js';
import { toast } from '../ui/toast.js';
import { goalOrder, getMode } from './difficulty.js';

export function completeGoal(goal) {
  const s = store.state;
  if (!s.startedAt || s.finishedAt || s.goals[goal]) return;
  if (!goalOrder(s).includes(goal)) return; // e.g. the separate domain goal doesn't exist in Quick
  store.update((st) => { st.goals[goal] = Date.now(); });
  sound.goal();
  const n = goalOrder(s).indexOf(goal) + 1;
  toast(`✔ ${t('goal.done', { n })} — ${tm(`goal.${goal}.title`, getMode(s))}`, 'success', 5000);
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
