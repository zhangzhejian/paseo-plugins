/** Time since the session last changed, in words: "2 小时前". */
export function age(iso:string,now=Date.now()){const m=Math.max(0,Math.floor((now-Date.parse(iso))/60000));if(!Number.isFinite(m))return '';if(m<1)return '刚刚';if(m<60)return `${m} 分钟前`;if(m<1440)return `${Math.floor(m/60)} 小时前`;return `${Math.floor(m/1440)} 天前`;}
/** The same span for a narrow column: "2h". */
export function shortAge(iso:string,now=Date.now()){const m=Math.max(0,Math.floor((now-Date.parse(iso))/60000));if(!Number.isFinite(m))return '';if(m<1)return 'now';if(m<60)return `${m}m`;if(m<1440)return `${Math.floor(m/60)}h`;return `${Math.floor(m/1440)}d`;}
/** A card's timestamp in local time; free text such as "未约定" passes through. */
export const when=(iso:string)=>{const d=new Date(iso);return Number.isNaN(d.getTime())?iso:d.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});};
