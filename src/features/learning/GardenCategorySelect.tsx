import {useState} from 'react';
import {View} from 'react-native';
import {BloomBottomSheet} from '../../components/ui/BloomBottomSheet';
import {BloomButton} from '../../components/ui/BloomButtonComponents';
import {BloomListRow} from '../../components/ui/BloomPageComponents';
import {BLOOM_UI,WEB_SPACE} from '../../theme/bloomUiTokens';
import {categoryGroups} from './articleCategories.cjs';

const options=[
  {id:'all',title:'Tất cả danh mục'},
  ...categoryGroups,
  {id:'uncategorized',title:'Chưa phân loại'},
];

export function GardenCategorySelect({value,onChange,onWrite}: {
  value:string;onChange:(value:string)=>void;onWrite?:()=>void;
}) {
  const [open,setOpen]=useState(false);
  const title=options.find(option=>option.id===value)?.title ?? options[0].title;
  return (
    <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:WEB_SPACE.xs}}>
      <BloomButton title={title} icon="chevron-down" iconPosition="right" variant="outline"
        accessibilityLabel={'Danh mục bài viết, '+title} accessibilityState={{expanded:open}}
        customStyle={{flex:1,minHeight:BLOOM_UI.input.height}} onPress={()=>setOpen(true)} />
      {onWrite && <BloomButton title="Viết bài" onPress={onWrite} />}
      <BloomBottomSheet visible={open} title="Danh mục bài viết" onClose={()=>setOpen(false)}>
        {options.map(option=>(
          <BloomListRow key={option.id} icon={value===option.id?'checkmark-circle-outline':'folder-outline'}
            title={option.title} onPress={()=>{onChange(option.id);setOpen(false);}} />
        ))}
      </BloomBottomSheet>
    </View>
  );
}
