import { createApp } from 'vue';
import { createPinia } from 'pinia';
import Vant, { Locale } from 'vant';
import enUS from 'vant/es/locale/lang/en-US';
import 'vant/lib/index.css';

import App from './App.vue';
import router from './router';
import { vSheetDrag } from './directives/sheetDrag';
import { useOfflineStore } from './stores/offline';
import { usePrinterStore } from './stores/printer';
import { useThemeStore } from './stores/theme';
import './styles/global.css';

const app = createApp(App);
const pinia = createPinia();

// 界面语言统一为英文（Vant 弹窗按钮、空态等默认文案）
Locale.use('en-US', enUS);

app.use(pinia);
app.use(router);
app.use(Vant);

// 底部弹层支持从标题区下拽关闭
app.directive('sheet-drag', vSheetDrag);

// 恢复主题偏好（localStorage 或系统），并跟随系统变化
useThemeStore(pinia).init();
// 启动即恢复离线队列并在有网时尝试补传
useOfflineStore(pinia).init();
// 尝试静默重连上次授权过的打印机（不弹出设备选择）
usePrinterStore(pinia).init();

app.mount('#app');
