<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import LibraryAssignees from '~/components/library/LibraryAssignees.vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import { userName } from '~/composables/libraryAccess';
import { BUTTON_OUTLINE, BUTTON_PRIMARY, BUTTON_TEXT, FIELD, FIELD_LABEL, ICON_BUTTON, SELECT } from '~/composables/libraryControls';
import {
  KIND_LABEL,
  SCHEDULE_FREQUENCIES,
  scheduleFormats,
  type LibraryNode,
  type Schedule,
} from '~/composables/useLibrary';

/**
 * The product's "Scheduled Reports" dialog, opened from the Schedule column:
 * the stored deliveries of one dashboard or report, and a form for a new one.
 * A schedule can be changed or deleted by whoever created it, or by an
 * administrator, as today.
 */
const props = defineProps<{
  node: LibraryNode;
  userId: string;
  /** Private content is delivered to its owner only: sending it to others would share it. */
  isPrivate: boolean;
  isAdministrator: boolean;
}>();

const emit = defineEmits<{ save: [schedules: Schedule[]]; close: [] }>();

const schedules = ref<Schedule[]>((props.node.schedules ?? []).map((entry) => ({ ...entry, recipients: [...entry.recipients] })));
const formats = computed(() => scheduleFormats(props.node.kind));

/** The schedule being written, when the form is open. */
const draft = ref<Schedule | null>(null);
const sendToMe = ref(true);
const outsideEmail = ref('');
const nameEl = ref<HTMLInputElement | null>(null);

function canChange(schedule: Schedule): boolean {
  return schedule.createdBy === props.userId || props.isAdministrator;
}

function start(): void {
  draft.value = {
    id: `new-${Date.now().toString(36)}`,
    name: '',
    method: 'Email',
    format: formats.value[0],
    frequency: 'Weekly',
    at: '08:00',
    recipients: [],
    active: true,
    createdBy: props.userId,
  };
  sendToMe.value = true;
  outsideEmail.value = '';
  // The form replaces the list, so focus has to follow it.
  nextTick(() => nameEl.value?.focus());
}

function addOutside(): void {
  const address = outsideEmail.value.trim();
  if (!draft.value || !/^\S+@\S+\.\S+$/.test(address) || draft.value.recipients.includes(address)) return;
  draft.value.recipients = [...draft.value.recipients, address];
  outsideEmail.value = '';
}

const draftProblem = computed(() => {
  if (!draft.value) return '';
  if (draft.value.name.trim() === '') return 'Give the schedule a name.';
  if (!sendToMe.value && draft.value.recipients.length === 0) return 'Add at least one recipient.';
  return '';
});

function addDraft(): void {
  if (!draft.value || draftProblem.value) return;
  const recipients = sendToMe.value
    ? [props.userId, ...draft.value.recipients.filter((id) => id !== props.userId)]
    : draft.value.recipients;
  schedules.value = [...schedules.value, { ...draft.value, name: draft.value.name.trim(), recipients }];
  draft.value = null;
}

function summary(schedule: Schedule): string {
  const count = schedule.recipients.length;
  return `${schedule.frequency} at ${schedule.at} · ${schedule.format} by ${schedule.method.toLowerCase()} to ${count} ${count === 1 ? 'recipient' : 'recipients'}`;
}

const dirty = computed(() => JSON.stringify(schedules.value) !== JSON.stringify(props.node.schedules ?? []));
</script>

<template>
  <LibraryDialog title="Scheduled Reports" width-class="max-w-[600px]" @close="emit('close')">
    <div class="mt-2 flex items-center gap-2.5">
      <span class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-canvas">
        <LibraryIcon :kind="node.kind" class="h-[18px] w-[18px] text-muted" />
      </span>
      <span class="min-w-0">
        <span class="block truncate text-sm font-medium text-ink">{{ node.name }}</span>
        <span class="block text-xs text-muted">{{ KIND_LABEL[node.kind] }} delivered as a file, on a schedule</span>
      </span>
    </div>

    <template #body>
      <div class="min-h-0 flex-1 overflow-y-auto border-t border-line px-6 py-4">
        <!-- The form for a new schedule -->
        <div v-if="draft" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <label>
              <span :class="FIELD_LABEL">Name</span>
              <input ref="nameEl" v-model="draft.name" type="text" :class="FIELD" />
            </label>
            <label>
              <span :class="FIELD_LABEL">Delivery method</span>
              <select v-model="draft.method" :class="SELECT">
                <option>Email</option>
                <option disabled title="Off by default: a system setting turns it on">File drop</option>
              </select>
            </label>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <label>
              <span :class="FIELD_LABEL">Format</span>
              <select v-model="draft.format" :class="SELECT">
                <option v-for="format in formats" :key="format">{{ format }}</option>
              </select>
            </label>
            <label>
              <span :class="FIELD_LABEL">Frequency</span>
              <select v-model="draft.frequency" :class="SELECT">
                <option v-for="frequency in SCHEDULE_FREQUENCIES" :key="frequency">{{ frequency }}</option>
              </select>
            </label>
            <label>
              <span :class="FIELD_LABEL">Time</span>
              <input v-model="draft.at" type="time" :class="FIELD" />
            </label>
          </div>
          <div>
            <span :class="FIELD_LABEL">Recipients</span>
            <label class="mb-2 flex cursor-pointer items-center gap-2 text-sm text-ink">
              <input v-model="sendToMe" type="checkbox" class="h-3.5 w-3.5 accent-brand" :disabled="isPrivate" />
              Send report to me
            </label>
            <p v-if="isPrivate" class="flex gap-2 rounded-md bg-canvas px-3 py-2 text-xs leading-5 text-muted">
              <LibraryIcon kind="private" class="mt-0.5 h-3.5 w-3.5" />
              Private content is delivered to you only. Move it to Shared to send it to others.
            </p>
            <template v-else>
              <LibraryAssignees v-model="draft.recipients" label="Recipients" placeholder="Add users or groups" :viewer-id="userId" />
              <div class="mt-2 flex gap-2">
                <input v-model="outsideEmail" type="email" aria-label="Outside e-mail address" placeholder="Outside e-mail address" :class="FIELD" @keydown.enter.prevent="addOutside" />
                <button type="button" :class="[BUTTON_OUTLINE, 'h-9 flex-shrink-0']" @click="addOutside">Add</button>
              </div>
            </template>
          </div>
        </div>

        <!-- The schedules of this item -->
        <template v-else>
          <div class="flex items-center justify-between gap-3">
            <h3 class="text-xs font-semibold text-ink">Schedules ({{ schedules.length }})</h3>
            <button type="button" data-autofocus :class="BUTTON_OUTLINE" @click="start">New schedule</button>
          </div>
          <ul class="mt-2" aria-label="Schedules">
            <li v-for="schedule in schedules" :key="schedule.id" class="flex min-h-[52px] items-center gap-3 border-b border-line py-1.5 last:border-b-0">
              <span
                class="h-2 w-2 flex-shrink-0 rounded-full"
                :class="schedule.active ? 'bg-success' : 'bg-subtle'"
                :title="schedule.active ? 'Active' : 'Inactive'"
              ></span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium text-ink">{{ schedule.name }}</span>
                <span class="block truncate text-xs text-muted">
                  {{ summary(schedule) }} · by {{ schedule.createdBy === userId ? 'you' : userName(schedule.createdBy) }}
                </span>
              </span>
              <template v-if="canChange(schedule)">
                <label class="flex cursor-pointer items-center gap-1.5 text-xs text-muted">
                  <input v-model="schedule.active" type="checkbox" class="h-3.5 w-3.5 accent-brand" />
                  Active
                </label>
                <button type="button" :class="ICON_BUTTON" :aria-label="`Delete ${schedule.name}`" title="Delete schedule" @click="schedules = schedules.filter((entry) => entry.id !== schedule.id)">
                  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </button>
              </template>
              <span v-else class="flex-shrink-0 text-xs text-muted" title="Only its creator or an administrator can change it">
                {{ schedule.active ? 'Active' : 'Inactive' }}
              </span>
            </li>
          </ul>
          <p v-if="schedules.length === 0" class="mt-3 text-sm text-muted">Not scheduled yet.</p>
        </template>
      </div>
    </template>

    <template #footer>
      <template v-if="draft">
        <p class="mr-auto text-xs font-medium text-danger" aria-live="polite">{{ draftProblem }}</p>
        <button type="button" :class="BUTTON_TEXT" @click="draft = null">Back</button>
        <button type="button" :class="BUTTON_PRIMARY" :disabled="draftProblem !== ''" @click="addDraft">Add schedule</button>
      </template>
      <template v-else>
        <button type="button" :class="BUTTON_TEXT" @click="emit('close')">{{ dirty ? 'Cancel' : 'Close' }}</button>
        <button type="button" :class="BUTTON_PRIMARY" :disabled="!dirty" @click="emit('save', schedules)">Save</button>
      </template>
    </template>
  </LibraryDialog>
</template>
