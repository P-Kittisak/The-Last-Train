<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AccountError } from '../../save/sync';
import MenuButton from '../components/MenuButton.vue';
import SubPage from '../components/SubPage.vue';
import { useSaves } from '../stores/saves';
import { useSettings } from '../stores/settings';

const saves = useSaves();
const { t } = useSettings();
const mode = ref<'login' | 'register'>('login');
const email = ref('');
const password = ref('');
const busy = ref(false);
const problem = ref<AccountError | null>(null);
const leaving = ref(false);
const ready = computed(() => email.value.includes('@') && password.value.length >= (mode.value === 'register' ? 10 : 1) && !busy.value);

async function submit(): Promise<void> {
  if (!ready.value) return;
  busy.value = true;
  problem.value = await saves.signIn(mode.value, email.value, password.value);
  busy.value = false;
  if (!problem.value) password.value = '';
}
async function leave(): Promise<void> {
  busy.value = true;
  problem.value = await saves.deleteAccount(password.value);
  busy.value = false;
  password.value = '';
  if (!problem.value) leaving.value = false;
}
function swap(): void {
  mode.value = mode.value === 'login' ? 'register' : 'login';
  problem.value = null;
}
</script>

<template>
  <SubPage :title="t('account.title')">
    <template v-if="saves.email">
      <p><span class="text-ash">{{ t('account.signedIn') }}</span> {{ saves.email }}</p>
      <p role="status" class="text-ash">{{ t(`account.sync.${saves.status}`) }}</p>
      <nav class="flex flex-col items-start">
        <MenuButton :disabled="saves.status === 'syncing'" @click="saves.sync()">{{ t('account.sync') }}</MenuButton>
        <MenuButton @click="saves.signOut()">{{ t('account.logout') }}</MenuButton>
        <MenuButton v-if="!leaving" @click="leaving = true">{{ t('account.delete') }}</MenuButton>
      </nav>
      <form v-if="leaving" class="flex max-w-sm flex-col gap-4" @submit.prevent="leave">
        <p class="text-ash">{{ t('account.delete.hint') }}</p>
        <label class="flex flex-col gap-1">{{ t('account.password') }}<input v-model="password" type="password" name="password" autocomplete="current-password" required maxlength="128" class="field" /></label>
        <p v-if="problem" role="alert" class="text-signal">{{ t(`account.error.${problem}`) }}</p>
        <div class="flex flex-col items-start">
          <MenuButton type="submit" :disabled="!password || busy">{{ t('account.delete.confirm') }}</MenuButton>
          <MenuButton @click="(leaving = false), (password = '')">{{ t('common.cancel') }}</MenuButton>
        </div>
      </form>
    </template>
    <form v-else class="flex max-w-sm flex-col gap-4" @submit.prevent="submit">
      <p class="text-ash">{{ t('account.intro') }}</p>
      <label class="flex flex-col gap-1">{{ t('account.email') }}<input v-model="email" type="email" name="email" autocomplete="email" required class="field" /></label>
      <label class="flex flex-col gap-1">
        {{ t('account.password') }}
        <input v-model="password" type="password" name="password" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'" required maxlength="128" class="field" />
        <span v-if="mode === 'register'" class="text-sm text-ash">{{ t('account.passwordHint') }}</span>
      </label>
      <p v-if="problem" role="alert" class="text-signal">{{ t(`account.error.${problem}`) }}</p>
      <div class="flex flex-col items-start">
        <MenuButton type="submit" :disabled="!ready">{{ t(mode === 'login' ? 'account.login' : 'account.register') }}</MenuButton>
        <MenuButton @click="swap">{{ t(mode === 'login' ? 'account.toRegister' : 'account.toLogin') }}</MenuButton>
      </div>
    </form>
  </SubPage>
</template>

<style scoped>
@reference '../style.css';
.field {
  @apply min-h-11 border-b border-bone/40 bg-night/50 px-2 text-base text-bone select-text focus:border-signal focus:outline-none;
}
</style>
