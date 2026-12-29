import {Pressable,Text,useWindowDimensions,View} from 'react-native';
import {Icon,type IconName} from './icons';
import type {Palette} from './theme';
import {selectedState,Sheet,type Press} from './ui';

export const panes=[['工作收件箱','inbox'],['统一待办','checks'],['Prod 发布','rocket'],['每日检查','calendar']] as const satisfies readonly (readonly [string,IconName])[];
/** 像编辑器标签页一样切换各个页面：选中的标签和下方页面连成一片。 */
export function PaneTabs({value,onChange,p}:{value:number;onChange:(index:number)=>void;p:Palette}){
 const {width}=useWindowDimensions(),narrow=width<520;
 return <View nativeID="wb-tabs" style={{flexDirection:'row',height:38,flexShrink:0,backgroundColor:p.panel}}><Sheet p={p} scope="wb-tabs"/>
  {panes.map(([label,icon],index)=>{const on=value===index;return <Pressable key={label} accessibilityRole="button" accessibilityLabel={`${label}页面`} {...selectedState(on)} onPress={()=>onChange(index)}
   style={({pressed,hovered}:Press)=>({flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:width<360?8:narrow?12:16,borderRightWidth:1,borderRightColor:p.line,borderBottomWidth:1,borderBottomColor:on?p.bg:p.line,backgroundColor:on?p.bg:pressed||hovered?p.raised:'transparent'})}>
   {on&&<View style={{position:'absolute',top:0,left:0,right:0,height:2,backgroundColor:p.ink}}/>}
   {!narrow&&<Icon name={icon} color={on?p.ink:p.muted}/>}<Text style={{color:on?p.ink:p.muted,fontSize:13,lineHeight:18,fontWeight:on?'600':'400'}}>{label}</Text>
  </Pressable>;})}
  <View style={{flex:1,borderBottomWidth:1,borderBottomColor:p.line}}/>
 </View>;
}
