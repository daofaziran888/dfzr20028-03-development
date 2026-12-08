<template>
  <div class="board-route" data-testid="material-board-page">
    <MaterialBoardPanel />
  </div>
</template>

<script setup lang="ts">
import MaterialBoardPanel from '@/components/MaterialBoardPanel.vue'
</script>

<style scoped>
.board-route {
  max-width: 760px;
  margin: 0 auto;
  padding-bottom: 48px;
}
@media (max-width: 720px) {
  .board-route {
    padding-bottom: max(32px, env(safe-area-inset-bottom));
  }
}
</style>
