<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();

function goHome() {
  router.push('/');
}
</script>

<template>
  <div class="nf">
    <div class="nf__card">
      <div class="nf__code">404</div>
      <h1>Страница не найдена</h1>
      <p>
        Запрашиваемый путь <code>{{ route.fullPath }}</code> не существует или был перемещён.
        Проверьте адрес или вернитесь на главную.
      </p>
      <button class="site-action nf__btn" @click="goHome">На главную</button>
    </div>
  </div>
</template>

<style scoped>
.nf {
  min-height: 100svh;
  display: grid;
  place-items: center;
  padding: 3rem var(--gutter);
  text-align: center;
}
.nf__card {
  max-width: 40rem;
  overflow-wrap: anywhere;
}
.nf__code {
  font: 500 clamp(7rem, 19vw, 16rem)/1 var(--display);
  letter-spacing: -0.05em;
  color: var(--color-link);
  margin-bottom: 2rem;
}
h1 {
  font: 500 clamp(2.25rem, 5vw, 4rem)/1.06 var(--display);
  letter-spacing: -0.035em;
  text-transform: uppercase;
}
p {
  margin: 1.25rem auto 2rem;
  max-width: 34rem;
  color: var(--color-text-secondary);
  text-wrap: balance;
}
code {
  font-size: 1em;
}
</style>
