import {useRef} from 'react';
import {Pressable,Text,View} from 'react-native';
import {Icon,type IconName} from './icons';
import type {Palette} from './theme';
import {useOwnWidth,selectedState,Sheet,type Press} from './ui';

export const panes=[['指挥中心','pulse'],['工作收件箱','inbox'],['统一待办','checks'],['Prod 发布','rocket'],['每日检查','calendar']] as const satisfies readonly (readonly [string,IconName])[];
/** 像编辑器标签页一样切换各个页面：选中的标签和下方页面连成一片。 */
export function PaneTabs({value,onChange,p,boardOnly=false}:{boardOnly?:boolean;value:number;onChange:(index:number)=>void;p:Palette}){
 const root=useRef<View>(null),[width,measure]=useOwnWidth(root),narrow=width<880;
 return <View ref={root} onLayout={measure} nativeID="wb-tabs" style={{flexDirection:'row',height:38,flexShrink:0,backgroundColor:p.panel}}><Sheet p={p} scope="wb-tabs"/>
  {(boardOnly?panes.slice(0,2):panes).map(([label,icon],index)=>{const on=value===index;return <Pressable key={label} accessibilityRole="button" accessibilityLabel={`${label}页面`} {...selectedState(on)} onPress={()=>onChange(index)}
   style={({pressed,hovered}:Press)=>({flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:narrow?0:12,...(narrow?{flex:1,justifyContent:"center" as const}:{}),borderRightWidth:1,borderRightColor:p.line,borderBottomWidth:1,borderBottomColor:on?p.bg:p.line,backgroundColor:on?p.bg:pressed||hovered?p.raised:'transparent'})}>
   {on&&<View style={{position:'absolute',top:0,left:0,right:0,height:2,backgroundColor:p.ink}}/>}
   {!narrow&&<Icon name={icon} color={on?p.ink:p.muted}/>}<Text style={{color:on?p.ink:p.muted,fontSize:13,lineHeight:18,fontWeight:on?'600':'400'}}>{!boardOnly&&width<480?['首页','收件箱','待办','发布','检查'][index]:label}</Text>
  </Pressable>;})}
  <View style={{...(narrow?{width:width<700?60:220}:{flex:1}),borderBottomWidth:1,borderBottomColor:p.line}}/>
 </View>;
}
