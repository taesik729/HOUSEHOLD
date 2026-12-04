<template>
  <!-- 앱 안 확인 모달. 안드로이드 시스템 confirm()은 테마 때문에 글자가 안 보여서 쓰지 않는다 -->
  <div class="modal-overlay" @click.self="$emit('cancel')">
    <div class="modal">
      <div class="modal-fixed-hd">
        <div class="modal-hd">
          <div class="modal-title">{{ title }}</div>
        </div>
      </div>
      <div class="modal-body">
        <p style="font-size:14px;color:var(--text-sub);line-height:1.7;padding:4px 0">{{ message }}</p>
      </div>
      <div class="modal-ft" style="display:flex;gap:8px">
        <button class="btn-secondary" style="flex:1" @click="$emit('cancel')">취소</button>
        <button class="btn-primary" style="flex:1;background:var(--expense)" @click="$emit('ok')">{{ okText }}</button>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  title:   { type: String, default: '삭제' },
  message: { type: String, default: '삭제하시겠습니까?' },
  okText:  { type: String, default: '삭제' },
})
defineEmits(['ok', 'cancel'])
</script>
