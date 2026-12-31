<script setup>
import { useId } from 'vue';

defineProps({ field: String, share: Number });
const id = useId();
const paint = name => 'url(#' + id + name + ')';
</script>

<template>
  <svg viewBox="0 0 160 144" aria-hidden="true" class="emblem">
    <defs>
      <linearGradient :id="id + 'glass'" x2="0" y2="1">
        <stop stop-color="currentColor" />
        <stop offset=".48" stop-color="#1378c3" />
        <stop offset="1" stop-color="#0c305b" />
      </linearGradient>
      <linearGradient :id="id + 'facet'" x2=".85" y2="1">
        <stop stop-color="#e5ffff" />
        <stop offset=".34" stop-color="currentColor" />
        <stop offset="1" stop-color="#1166b5" />
      </linearGradient>
      <linearGradient :id="id + 'light'" x2="0" y2="1">
        <stop stop-color="currentColor" stop-opacity="0" />
        <stop offset="1" stop-color="currentColor" stop-opacity=".36" />
      </linearGradient>
      <radialGradient :id="id + 'halo'">
        <stop stop-color="currentColor" stop-opacity=".48" />
        <stop offset="1" stop-color="#087add" stop-opacity="0" />
      </radialGradient>
    </defs>
    <ellipse cx="80" cy="93" rx="85" ry="58" :fill="paint('halo')" />
    <g fill="none" stroke="currentColor" stroke-width="1">
      <ellipse cx="80" cy="113" rx="69" ry="22" opacity=".4" stroke-dasharray="1 3 8 3" />
      <ellipse cx="80" cy="116" rx="56" ry="17" opacity=".72" />
      <ellipse cx="80" cy="110" rx="58" ry="18" stroke-width="3" stroke-opacity=".28" />
      <ellipse cx="80" cy="107" rx="58" ry="18" :fill="paint('light')" />
      <ellipse cx="80" cy="107" rx="46" ry="13" opacity=".56" />
      <ellipse cx="80" cy="107" rx="58" ry="18" pathLength="100" :stroke-dasharray="share * 100 + ' 100'"
        stroke-linecap="round" stroke="#dfffff" stroke-width="2.6" />
    </g>
    <path d="M20 49H140L132 108Q80 130 28 108Z" :fill="paint('light')" />
    <g fill="none" stroke="currentColor" opacity=".56">
      <path d="M29 99V72M135 86V70M40 64V50M125 51V40M33 56V51M131 99V94" />
      <circle cx="29" cy="69" r="1" /><circle cx="131" cy="93" r="1" />
    </g>
    <g stroke="currentColor" stroke-linejoin="round" stroke-width="1.35">
      <g v-if="field === 'grade'">
        <path d="M48 56V85Q80 106 112 85V56Z" :fill="paint('glass')" />
        <path d="M48 76Q80 98 112 76V84Q80 106 48 84Z" :fill="paint('facet')" />
        <path d="M24 45V51L80 78L136 51V45" fill="#0b4277" />
        <path d="M24 45L80 18L136 45L80 72Z" :fill="paint('facet')" stroke="#b8faff" />
        <path d="M34 45L80 23L126 45L80 67Z" fill="#164c95" opacity=".72" />
        <path d="M80 45L121 63V82" stroke="#ffe6ae" stroke-width="2.3" fill="none" />
        <path d="M121 79L117 94L125 92Z" fill="#ffd790" stroke="#ffebb8" />
        <ellipse cx="80" cy="44" rx="5" ry="2.8" fill="#e8ffff" />
      </g>
      <g v-else-if="field === 'dep'">
        <path d="M28 91L78 76L132 91V96L81 112L28 96Z" fill="#125589" />
        <path d="M28 91L81 107L132 91L78 76Z" :fill="paint('facet')" />
        <path d="M34 51L93 36L126 48V90L69 104L34 90Z" :fill="paint('glass')" />
        <path d="M34 51L69 63V104L34 90Z" fill="#0c365e" />
        <path d="M40 55V91M50 58V95M60 62V99M75 64V101M88 61V98M101 58V94M114 55V91M123 52V89"
          stroke-width="4.8" :stroke="paint('facet')" />
        <path d="M28 47L53 23L105 12L132 34V47L69 63L28 48Z" fill="#115096" />
        <path d="M53 23L105 12L132 34L73 48Z" :fill="paint('facet')" />
        <path d="M28 47L53 23L73 48V57Z" :fill="paint('glass')" />
        <path d="M28 47L72 60L132 44M72 48L132 34" stroke="#bbfaff" fill="none" stroke-width="2" />
        <circle cx="53" cy="39" r="4" fill="#dbffff" />
      </g>
      <g v-else-if="field === 'profession'">
        <g v-for="offset in [38, 19, 0]" :key="offset" :transform="'translate(0 ' + offset + ')'">
          <path d="M33 40V54L77 75L131 52V39Z" :fill="paint('glass')" />
          <path d="M78 64V72L128 51V43Z" fill="#d7faff" />
          <path d="M30 40L84 17L131 39L77 63Z" :fill="paint('facet')" stroke="#c0f8ff" />
          <path d="M41 44L94 22M66 37L89 27L101 33L78 43Z" fill="#22629e" />
        </g>
      </g>
      <g v-else>
        <path d="M73 54L46 102M89 53L110 102M79 52V92" fill="none" stroke-width="4" />
        <path d="M31 28L125 15L132 20V79L37 93L31 87Z" :fill="paint('glass')" />
        <path d="M37 32L132 20V79L37 93Z" :fill="paint('facet')" />
        <path d="M42 36L127 25V74L42 87Z" fill="#0e477a" />
        <path d="M84 43L115 39M84 54L112 50M84 65L104 62" stroke="#cffbff" stroke-width="3" />
        <circle cx="64" cy="51" r="7" :fill="paint('facet')" />
        <path d="M52 72Q54 53 76 64V69Z" :fill="paint('facet')" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.emblem { color: var(--crystal); }
</style>
