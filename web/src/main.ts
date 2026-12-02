import { createApp } from 'vue';
import { createPinia } from 'pinia';
import Vant from 'vant';
import 'vant/lib/index.css';

import App from './App.vue';
import router from './router';
import { useOfflineStore } from './stores/offline';
import './styles/global.css';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(router);
app.use(Vant);

// 启动即恢复离线队列并在有网时尝试补传
useOfflineStore(pinia).init();

app.mount('#app');
