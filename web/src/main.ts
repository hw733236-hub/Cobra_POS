import { createApp } from 'vue';
import { createPinia } from 'pinia';
import Vant from 'vant';
import 'vant/lib/index.css';

import App from './App.vue';
import router from './router';
import { useOfflineStore } from './stores/offline';
import { usePrinterStore } from './stores/printer';
import './styles/global.css';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(router);
app.use(Vant);

// 启动即恢复离线队列并在有网时尝试补传
useOfflineStore(pinia).init();
// 尝试静默重连上次授权过的打印机（不弹出设备选择）
usePrinterStore(pinia).init();

app.mount('#app');
