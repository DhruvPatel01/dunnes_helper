<template>
  <div class="px-3 pt-3 pb-2 bg-white sticky top-0 z-10 border-b border-gray-100">
    <div class="relative">
      <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        v-model="query"
        type="text"
        placeholder="Search or add items..."
        class="w-full pl-9 pr-16 py-2.5 bg-gray-100 rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary/30"
        @keydown="onKeydown"
        @input="onInput"
        @focus="focused = true"
        @blur="focused = false"
      />
      <button
        v-if="query"
        class="absolute right-9 top-1/2 -translate-y-1/2 text-gray-400 p-1"
        @click="clearQuery"
      >✕</button>
      <button
        class="absolute right-2 top-1/2 -translate-y-1/2 p-1"
        :class="listening ? 'text-red-500' : voiceSupported ? 'text-gray-400' : 'text-gray-300'"
        :title="listening ? 'Stop voice mode' : 'Voice mode'"
        :aria-label="listening ? 'Stop voice mode' : 'Voice mode'"
        @click="toggleVoice"
      >
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10v1a7 7 0 0 0 14 0v-1" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      </button>
    </div>

    <div v-if="listening || voiceError || voiceMessage" class="mt-2 flex items-center gap-2 text-xs">
      <span v-if="listening" class="flex items-center gap-2 text-gray-500 min-w-0">
        <span class="w-2 h-2 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
        <span>Listening… say items</span>
        <span v-if="voiceText" class="text-gray-700 font-medium truncate">“{{ voiceText }}”</span>
        <button class="ml-auto text-red-500 underline flex-shrink-0" @click="stopVoice">Stop</button>
      </span>
      <p v-if="voiceError" class="text-red-500">{{ voiceError }}</p>
      <p v-if="voiceMessage" class="text-green-600 font-medium">{{ voiceMessage }}</p>
    </div>

    <div v-if="voiceMiss" class="mt-2">
      <p class="text-xs text-gray-400 mb-1">
        {{ voiceAmbiguous ? `Multiple matches for “${voiceMiss}” — pick one:` : `No exact match for “${voiceMiss}”. Pick one:` }}
      </p>
      <div v-if="voiceSuggestions.length" class="rounded-xl border border-gray-200 overflow-hidden">
        <button
          v-for="product in voiceSuggestions"
          :key="product.id"
          class="w-full flex items-center justify-between px-3 py-2.5 border-b border-gray-50 last:border-0 active:bg-primary-50"
          @click="addVoiceSuggestion(product)"
        >
          <span class="item-name">{{ product.name }}</span>
          <span class="item-price">€{{ product.price.toFixed(2) }}</span>
        </button>
      </div>
      <p v-else class="text-xs text-gray-300">No catalog items to suggest</p>
    </div>

    <!-- Unified dropdown: full catalog at rest, narrows as user types -->
    <div v-if="focused && displayItems.length > 0 && !createOpen" ref="dropdown" class="dropdown">
      <div
        v-for="(product, idx) in displayItems"
        :key="product.id"
        class="dropdown-row transition-colors"
        :class="idx === activeIdx ? 'bg-primary-50' : ''"
        @mouseenter="activeIdx = idx"
        @mouseleave="activeIdx = -1"
        @mousedown.prevent
        @click="addItem(product, true)"
      >
        <span class="item-name">{{ product.name }}</span>
        <div class="flex items-center gap-1 flex-shrink-0">
          <span class="item-price mr-1">€{{ product.price.toFixed(2) }}</span>
          <button
            v-if="itemQty(product.id) > 0"
            class="qty-btn"
            @mousedown.prevent
            @click.stop="decItem(product)"
          >-</button>
          <span
            v-if="itemQty(product.id) > 0"
            class="w-5 text-center text-sm font-medium text-gray-700"
          >{{ itemQty(product.id) }}</span>
          <button
            class="qty-btn"
            @mousedown.prevent
            @click.stop="addItem(product)"
          >+</button>
        </div>
      </div>
    </div>

    <!-- No results → create inline -->
    <div v-if="query && displayItems.length === 0 && !createOpen && !voiceMiss" class="mt-2">
      <p class="text-xs text-gray-400 text-center mb-2">No matching items in catalog</p>
      <button
        class="w-full py-2 text-xs font-medium text-primary border border-primary/30 rounded-xl bg-primary/5 active:bg-primary/10"
        @click="openCreate"
      >+ Create "{{ query }}" in catalog</button>
    </div>

    <!-- Inline create form -->
    <div v-if="createOpen" class="mt-2 space-y-2">
      <div class="flex items-center gap-2">
        <input v-model="newName" type="text" placeholder="Name" class="input flex-1" />
        <div class="relative">
          <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">€</span>
          <input
            ref="priceInput"
            v-model="newPrice"
            type="number" min="0" step="0.01" placeholder="0.00"
            class="input w-24 pl-6 pr-2"
            @keydown.enter="submitCreate"
          />
        </div>
      </div>
      <CategoryInput
        v-model="newCategory"
        @keydown.enter="submitCreate"
      />
      <p v-if="createError" class="text-xs text-red-500">{{ createError }}</p>
      <div class="flex gap-2">
        <button class="action-btn border border-gray-200 text-gray-500" @click="createOpen = false">Cancel</button>
        <button class="action-btn bg-primary text-white font-medium active:bg-primary-600" @click="submitCreate">Add to list</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useCatalogStore } from '../../stores/catalogStore.ts'
import { useListsStore } from '../../stores/listsStore.ts'
import CategoryInput from '../shared/CategoryInput.vue'
import { getSpeechRecognition, type SpeechRecognitionCtor } from '../../utils/speech.ts'
import { closestProducts } from '../../utils/productSuggest.ts'
import type { CatalogProduct } from '../../types'

const props = defineProps<{ listId: string }>()

const catalog = useCatalogStore()
const listsStore = useListsStore()

const query = ref('')
const activeIdx = ref(-1)
const createOpen = ref(false)
const focused = ref(false)
const newName = ref('')
const newCategory = ref('')
const newPrice = ref('')
const createError = ref('')
const priceInput = ref<HTMLInputElement | null>(null)
const dropdown = ref<HTMLElement | null>(null)

const speechRecognitionCtor = getSpeechRecognition()
const voiceSupported = speechRecognitionCtor !== null
const listening = ref(false)
const voiceText = ref('')
const voiceError = ref('')
const voiceMessage = ref('')
const voiceMiss = ref('')
const voiceAmbiguous = ref(false)
const voiceSuggestions = ref<CatalogProduct[]>([])
let recognition: InstanceType<SpeechRecognitionCtor> | null = null

function scoreItem(product: CatalogProduct): number {
  return catalog.recommendationScores.get(product.id!) ?? -Infinity
}

const normalizeName = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')

const displayItems = computed(() => catalog.searchProducts(query.value, (a, b) =>
  scoreItem(b) - scoreItem(a) || a.name.localeCompare(b.name)
))

function itemQty(productId: number | undefined): number {
  if (productId === undefined) return 0
  const list = listsStore.lists.find(l => l.id === props.listId)
  return list?.items.find(i => i.productId === productId)?.quantity ?? 0
}

function decItem(product: CatalogProduct): void {
  const qty = itemQty(product.id!)
  if (qty > 0) listsStore.updateItemQuantity(props.listId, product.id!, qty - 1)
}

watch(displayItems, () => { activeIdx.value = -1 })

function addItem(product: CatalogProduct, clearQuery = false): void {
  listsStore.addItemToList(props.listId, product)
  if (clearQuery) query.value = ''
  activeIdx.value = -1
}

function onInput(): void {
  activeIdx.value = -1
  createOpen.value = false
  voiceMiss.value = ''
  voiceAmbiguous.value = false
  voiceSuggestions.value = []
  voiceMessage.value = ''
}

function clearQuery(): void {
  query.value = ''
  activeIdx.value = -1
  createOpen.value = false
  voiceMiss.value = ''
  voiceAmbiguous.value = false
  voiceSuggestions.value = []
}

function openCreate() {
  newName.value = query.value
  newCategory.value = ''
  newPrice.value = ''
  createError.value = ''
  createOpen.value = true
  nextTick(() => priceInput.value?.focus())
}

async function submitCreate() {
  createError.value = ''
  if (!newName.value.trim()) { createError.value = 'Name is required'; return }
  if (!newCategory.value.trim()) { createError.value = 'Category is required'; return }
  const p = parseFloat(newPrice.value)
  if (!Number.isFinite(p) || p <= 0) { createError.value = 'Enter a valid price'; return }
  const product = await catalog.addProduct(newName.value.trim(), newCategory.value.trim(), p)
  listsStore.addItemToList(props.listId, product)
  query.value = ''
  createOpen.value = false
}

function onKeydown(e: KeyboardEvent): void {
  const items = displayItems.value
  if (!items.length || createOpen.value) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIdx.value = Math.min(activeIdx.value + 1, items.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIdx.value = Math.max(activeIdx.value - 1, -1)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    if (items.length === 1) addItem(items[0], true)
    else if (activeIdx.value >= 0) addItem(items[activeIdx.value], true)
  } else if (e.key === 'Escape') {
    focused.value = false
    activeIdx.value = -1
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    nextTick(() => dropdown.value?.children[activeIdx.value]?.scrollIntoView({ block: 'nearest' }))
  }
}

function toggleVoice(): void {
  if (listening.value) stopVoice()
  else startVoice()
}

function startVoice(): void {
  if (!speechRecognitionCtor) {
    voiceError.value = 'Voice input is not supported in this browser. Try Chrome or Edge.'
    return
  }
  if (!window.isSecureContext) {
    voiceError.value = 'Voice input needs HTTPS (or localhost). Chrome blocks the microphone on plain HTTP.'
    return
  }
  if (!navigator.onLine) {
    voiceError.value = 'Voice input needs an internet connection in Chrome.'
    return
  }
  voiceError.value = ''
  voiceMessage.value = ''
  voiceText.value = ''
  voiceMiss.value = ''
  voiceAmbiguous.value = false
  voiceSuggestions.value = []
  const rec = new speechRecognitionCtor()
  recognition = rec
  rec.lang = 'en-IE'
  rec.continuous = true
  rec.interimResults = true
  rec.maxAlternatives = 1
  rec.onresult = (event) => {
    const finalParts: string[] = []
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const result = event.results[index]
      const transcript = result[0]?.transcript?.trim() ?? ''
      if (!transcript) continue
      if (result.isFinal) finalParts.push(transcript)
      else voiceText.value = transcript
    }
    if (finalParts.length) handleVoiceUtterance(finalParts.join(' '))
  }
  rec.onend = () => {
    if (listening.value && recognition === rec) {
      try { rec.start() } catch { recognition = null }
    }
  }
  rec.onerror = (event) => {
    if (event.error === 'no-speech' || event.error === 'aborted') return
    const messages: Record<string, string> = {
      'not-allowed': 'Microphone access is blocked. Allow it in the browser, or use HTTPS/localhost.',
      'service-not-allowed': 'Microphone access is blocked. Allow it in the browser, or use HTTPS/localhost.',
      'audio-capture': 'No microphone found.',
      'network': 'Voice recognition needs an internet connection.'
    }
    voiceError.value = messages[event.error] ?? `Voice input failed: ${event.error}`
    stopVoice()
  }
  try {
    rec.start()
    listening.value = true
  } catch {
    voiceError.value = 'Could not start voice input'
    recognition = null
  }
}

function stopVoice(): void {
  listening.value = false
  const rec = recognition
  recognition = null
  if (rec) {
    rec.onend = null
    rec.onerror = null
    try { rec.stop() } catch { /* already stopped */ }
  }
  voiceText.value = ''
}

function handleVoiceUtterance(text: string): void {
  const command = text.toLowerCase().trim()
  if (['done', 'stop', 'stop listening', 'stop voice'].includes(command)) {
    voiceMiss.value = ''
    voiceAmbiguous.value = false
    voiceSuggestions.value = []
    query.value = ''
    voiceMessage.value = 'Voice mode stopped'
    stopVoice()
    return
  }

  const needle = normalizeName(text)
  const exact = catalog.items.filter(product => normalizeName(product.name) === needle)

  if (exact.length === 1) {
    addItem(exact[0])
    voiceMessage.value = `Added ${exact[0].name}`
    voiceMiss.value = ''
    voiceAmbiguous.value = false
    voiceSuggestions.value = []
    query.value = ''
    activeIdx.value = -1
    createOpen.value = false
    return
  }

  const ranked = catalog.searchProducts(text, (a, b) =>
    scoreItem(b) - scoreItem(a) || a.name.localeCompare(b.name)
  )
  voiceMessage.value = ''
  voiceMiss.value = text
  voiceAmbiguous.value = exact.length > 1
  voiceSuggestions.value = ranked.length ? ranked : closestProducts(catalog.items, text)
  query.value = text
  activeIdx.value = -1
  createOpen.value = false
}

function addVoiceSuggestion(product: CatalogProduct): void {
  addItem(product)
  voiceMessage.value = `Added ${product.name}`
  voiceMiss.value = ''
  voiceAmbiguous.value = false
  voiceSuggestions.value = []
  query.value = ''
}

onBeforeUnmount(() => stopVoice())
</script>

<style scoped>
.dropdown      { @apply mt-1 bg-white rounded-xl border border-gray-200 shadow-lg max-h-[50vh] overflow-y-auto; }
.dropdown-row  { @apply w-full flex items-center justify-between px-3 py-2.5 border-b border-gray-50 last:border-0; }
.item-name     { @apply text-sm font-medium text-gray-800 truncate; }
.item-price    { @apply text-sm font-bold text-primary ml-2 flex-shrink-0; }
.action-btn    { @apply flex-1 py-2 text-sm rounded-xl; }
.qty-btn       { @apply w-6 h-6 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 text-sm active:bg-gray-100; }
</style>
