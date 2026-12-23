<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';

import MenuItem from './MenuItem.vue';
import { currentUserId, findUser } from '~/composables/libraryAccess';
import { KIND_PATH, LIBRARY_PATH, type LibraryItemKind } from '~/composables/useLibrary';
import SimbaLogo from '~/assets/images/simba-logo.svg';
import HideLeftSideBarIcon from '~/assets/images/hide-left-side-bar-fill.svg';
import ArrowLeftIcon from '~/assets/images/arrow-left-s-line.svg';
import SearchIcon from '~/assets/images/search-line.svg';
import HomeIcon from '~/assets/images/home-5-fill.svg';
import AllContentIcon from '~/assets/images/archive-stack-fill.svg';
import ProjectsIcon from '~/assets/images/briefcase-fill.svg';
import ViewsIcon from '~/assets/images/artboard-fill.svg';
import WorkspaceIcon from '~/assets/images/workspace-fill.svg';
import DataIcon from '~/assets/images/database-2-fill.svg';
import BusinessIcon from '~/assets/images/pie-chart-2-fill.svg';
import ConnectionsIcon from '~/assets/images/plug-fill.svg';
import VisualsIcon from '~/assets/images/bar-chart-fill.svg';
import DashboardsIcon from '~/assets/images/layout-grid-fill.svg';
import ReportsIcon from '~/assets/images/file-list-fill.svg';
import AdminIcon from '~/assets/images/tree-node.svg';
import HelpIcon from '~/assets/images/question-line.svg';
import AvatarIcon from '~/assets/images/Avatar.svg';

/** Full wordmark at h-7 (28px); symbol is the first 25/125 of that width. */
const LOGO_HEIGHT_PX = 28;
const LOGO_FULL_WIDTH_PX = (125 / 36) * LOGO_HEIGHT_PX;
const LOGO_SYMBOL_WIDTH_PX = (25 / 36) * LOGO_HEIGHT_PX;
/** Matches MenuItem: (w-8 - icon) / 2 so the mark lines up with nav icons. */
const LOGO_ICON_COLUMN_INSET_PX = (32 - LOGO_SYMBOL_WIDTH_PX) / 2;

const isCollapsed = ref(true);
const searchInput = ref<HTMLInputElement | null>(null);

const emit = defineEmits(['update:collapsed']);

function openMenu() {
  isCollapsed.value = false;
}

function closeMenu() {
  isCollapsed.value = true;
}

function openMenuAndFocusSearch() {
  openMenu();
  nextTick(() => {
    searchInput.value?.focus();
  });
}

watch(isCollapsed, (newValue) => {
    emit('update:collapsed', newValue);
    closeAvatarMenu();
});

interface SideMenuEntry {
  name: string;
  icon: string;
  route?: string;
  /** Other addresses that belong to this entry, such as the canvas of a data source. */
  also?: string[];
  /** Set on the type pages: the one type the page lists. */
  kind?: LibraryItemKind;
}

const allMenuItems: SideMenuEntry[] = [
  { name: 'Home', icon: HomeIcon, route: '/' },
  { name: 'Workspaces', icon: WorkspaceIcon, route: '/workspace' },
  { name: 'Library', icon: AllContentIcon, route: LIBRARY_PATH },
  { name: 'Projects', icon: ProjectsIcon },
  { name: 'Views', icon: ViewsIcon },
  // The type pages: the Library's folders, one type each.
  { name: 'Connections', icon: ConnectionsIcon, route: KIND_PATH.connection, kind: 'connection' },
  { name: 'Data Sources', icon: DataIcon, route: KIND_PATH['data-source'], also: ['/data-sources'], kind: 'data-source' },
  { name: 'Visuals', icon: VisualsIcon, route: KIND_PATH.visual, kind: 'visual' },
  { name: 'Dashboards', icon: DashboardsIcon, route: KIND_PATH.dashboard, kind: 'dashboard' },
  { name: 'Reports', icon: ReportsIcon, route: KIND_PATH.report, kind: 'report' },
  { name: 'Business', icon: BusinessIcon },
];

/** Someone who has only some of the type pages sees neither the Library nor the other type pages. */
const menuItems = computed(() => {
  const pages = findUser(currentUserId.value)?.pages;
  if (!pages) return allMenuItems;
  return allMenuItems.filter((item) => (item.kind ? pages.includes(item.kind) : item.route !== LIBRARY_PATH));
});

const bottomMenuItems = [
    { name: 'Administration', icon: AdminIcon },
    { name: 'Help', icon: HelpIcon },
];

const isAvatarMenuOpen = ref(false);
const avatarButton = ref<HTMLButtonElement | null>(null);
const avatarMenu = ref<HTMLElement | null>(null);
const avatarMenuStyle = ref<Record<string, string>>({});

function closeAvatarMenu() {
  isAvatarMenuOpen.value = false;
}

function positionAvatarMenu() {
  const rect = avatarButton.value?.getBoundingClientRect();
  if (!rect) return;

  if (isCollapsed.value) {
    avatarMenuStyle.value = {
      left: `${rect.right + 8}px`,
      bottom: `${window.innerHeight - rect.bottom}px`,
      width: '224px',
    };
    return;
  }

  avatarMenuStyle.value = {
    left: `${rect.left + 12}px`,
    bottom: `${window.innerHeight - rect.top + 6}px`,
    width: `${Math.max(rect.width - 24, 200)}px`,
  };
}

function toggleAvatarMenu() {
  isAvatarMenuOpen.value = !isAvatarMenuOpen.value;
  if (isAvatarMenuOpen.value) {
    nextTick(positionAvatarMenu);
  }
}

function onAvatarMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeAvatarMenu();
    avatarButton.value?.focus();
  }
}

function onDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node | null;
  if (!target) return;
  if (avatarButton.value?.contains(target) || avatarMenu.value?.contains(target)) return;
  closeAvatarMenu();
}

function openChangePasswordFlow() {
  closeAvatarMenu();
  navigateTo('/change-password');
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown);
});

</script>

<template>
    <aside
        class="relative flex flex-col h-screen text-white bg-[#25262E] transition-all duration-300 ease-in-out"
        :class="[isCollapsed ? 'w-14 items-center' : 'w-64', isCollapsed ? 'cursor-e-resize' : 'cursor-default']"
    >
        <!-- 4px brand edge between menu and main content (Violet Bloom) -->
        <div
            class="pointer-events-none absolute inset-y-0 right-0 z-10 w-1"
            style="background: linear-gradient(214deg, rgb(134 61 255) 0%, rgb(255 125 197) 100%)"
            aria-hidden="true"
        ></div>

        <!-- Header: one logo, clipped — expands right only so left edge never shifts -->
        <div
            class="relative flex w-full items-center px-3 py-3"
            :class="[isCollapsed ? 'cursor-e-resize' : 'cursor-default']"
            @click="isCollapsed ? openMenu() : null"
        >
            <div class="flex min-w-0 flex-1 items-center overflow-hidden">
                <div
                    class="overflow-hidden transition-[width] duration-300 ease-in-out"
                    :style="{
                        width: `${isCollapsed ? LOGO_SYMBOL_WIDTH_PX : LOGO_FULL_WIDTH_PX}px`,
                        marginLeft: `${LOGO_ICON_COLUMN_INSET_PX}px`,
                    }"
                >
                    <img
                        :src="SimbaLogo"
                        alt="Simba"
                        class="max-w-none"
                        :style="{ height: `${LOGO_HEIGHT_PX}px`, width: `${LOGO_FULL_WIDTH_PX}px` }"
                    />
                </div>
            </div>
            <button
                v-if="!isCollapsed"
                type="button"
                class="ml-2 flex-shrink-0 cursor-w-resize"
                aria-label="Collapse menu"
                @click.stop="closeMenu"
            >
                <img :src="HideLeftSideBarIcon" class="h-6 w-6" alt="" />
            </button>
            <button
                v-else
                type="button"
                class="absolute -right-[4px] cursor-e-resize"
                aria-label="Expand menu"
                @click.stop="openMenu"
            >
                <img :src="ArrowLeftIcon" class="h-6 w-6 transition-transform duration-300" alt="" />
            </button>
        </div>

        <!-- Search -->
        <div class="w-full px-3 py-2" @click.stop>
            <div
                class="flex items-center rounded-md"
                :class="{ 'bg-[#181818] border border-[#454545]': !isCollapsed }"
            >
                <div class="flex items-center justify-center w-8 h-8 flex-shrink-0 cursor-pointer" @click="isCollapsed ? openMenuAndFocusSearch() : null">
                    <img :src="SearchIcon" class="w-4 h-4" />
                </div>
                <input
                    ref="searchInput"
                    type="text"
                    class="text-white bg-transparent focus:outline-none transition-all duration-200"
                    :class="{
                        'w-0 opacity-0': isCollapsed,
                        'w-full pl-2 opacity-100': !isCollapsed
                    }"
                    placeholder="Search"
                    :disabled="isCollapsed"
                />
            </div>
        </div>

        <!-- Menu Items -->
        <nav class="w-full" @click.stop>
            <ul>
                <MenuItem v-for="item in menuItems" :key="item.name" :item="item" :is-collapsed="isCollapsed" />
            </ul>
        </nav>

        <div class="flex-1 h-full w-full" @click.stop="[isCollapsed ? openMenu() : null]"></div>

        <!-- Bottom Menu Items -->
        <div @click.stop class="w-full">
            <ul>
                <MenuItem v-for="item in bottomMenuItems" :key="item.name" :item="item" :is-collapsed="isCollapsed" />
            </ul>
            <div class="relative">
                <button
                    ref="avatarButton"
                    type="button"
                    class="relative flex w-full items-center px-3 py-2 transition-colors hover:bg-[#1C1D22] focus:outline-none focus-visible:bg-[#1C1D22] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/40"
                    :aria-expanded="isAvatarMenuOpen"
                    aria-haspopup="menu"
                    aria-controls="account-menu"
                    aria-label="Account menu"
                    @click="toggleAvatarMenu"
                    @keydown="onAvatarMenuKeydown"
                >
                    <div class="flex h-8 w-8 flex-shrink-0 items-center justify-center">
                        <img :src="AvatarIcon" alt="" class="h-8 w-8 rounded-full" />
                    </div>
                    <span
                        class="whitespace-nowrap transition-all duration-200"
                        :class="[isCollapsed ? 'ml-0 w-0 opacity-0' : 'ml-4 w-auto opacity-100']"
                    >
                        John Doe
                    </span>
                </button>

                <Teleport to="body">
                    <div
                        v-if="isAvatarMenuOpen"
                        id="account-menu"
                        ref="avatarMenu"
                        role="menu"
                        aria-label="Account"
                        class="fixed z-50 overflow-hidden rounded-md border border-[#E2E2E2] bg-white py-1 shadow-lg"
                        :style="avatarMenuStyle"
                        @keydown="onAvatarMenuKeydown"
                    >
                        <div class="border-b border-[#E2E2E2] px-3 py-2">
                            <p class="text-sm font-medium text-[#25262E]">John Doe</p>
                            <p class="text-xs text-[#6B6B6B]">john.doe@simba.io</p>
                        </div>
                        <button
                            type="button"
                            role="menuitem"
                            class="block w-full px-3 py-2 text-left text-sm text-[#25262E] hover:bg-[#F8F6FC] focus:bg-[#F8F6FC] focus:outline-none"
                            @click="openChangePasswordFlow"
                        >
                            Change password flow
                        </button>
                    </div>
                </Teleport>
            </div>
        </div>
    </aside>
</template>
