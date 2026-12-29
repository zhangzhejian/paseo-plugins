import {dark,light,paletteOf,type ThemeColors} from '../client/theme';
/** Paseo 自带主题的真实色值，预览用 `?theme=claude` 切换；不带参数时按 `?dark` 取默认深浅色。 */
const themes:Record<string,Required<ThemeColors>>={
 light:{surface0:'#ffffff',surface1:'#fafafa',surface2:'#f4f4f5',border:'#e4e4e7',foreground:'#1a1a1e',foregroundMuted:'#71717a'},
 dark:{surface0:'#181B1A',surface1:'#1E2120',surface2:'#272A29',border:'#252B2A',foreground:'#fafafa',foregroundMuted:'#A1A5A4'},
 zinc:{surface0:'#18181b',surface1:'#1f1f22',surface2:'#27272a',border:'#27272a',foreground:'#fafafa',foregroundMuted:'#a1a1aa'},
 midnight:{surface0:'#161820',surface1:'#1c1e27',surface2:'#252731',border:'#242631',foreground:'#fafafa',foregroundMuted:'#9a9db0'},
 claude:{surface0:'#1f1f1e',surface1:'#262523',surface2:'#2f2d2b',border:'#2f2d2b',foreground:'#fafafa',foregroundMuted:'#ada9a5'},
 ghostty:{surface0:'#282c34',surface1:'#2f333d',surface2:'#383c48',border:'#3a3e4a',foreground:'#ffffff',foregroundMuted:'#c8ccd8'},
 black:{surface0:'#000000',surface1:'#0a0a0a',surface2:'#181818',border:'#1f1f1f',foreground:'#fafafa',foregroundMuted:'#a1a1aa'},
};
const query=new URLSearchParams(location.search),picked=themes[query.get('theme')??''];
export const previewColors=picked??themes[query.has('dark')?'dark':'light'];
export const previewPalette=picked?paletteOf(picked):query.has('dark')?dark:light;
