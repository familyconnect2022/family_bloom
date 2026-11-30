import React from 'react';
import {reportDeveloperCrash} from '../../services/error/developerCrashJournal';
type Props={context:'article_formula'|'article_reader';fallback:React.ReactNode;children:React.ReactNode};
export class ArticleRenderBoundary extends React.Component<Props,{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(error:Error){reportDeveloperCrash(error,this.props.context,false);}
 render(){return this.state.failed?this.props.fallback:this.props.children;}
}
