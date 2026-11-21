export function reviewedReconstructionMetadata(object,note,resolution){
 if(typeof note!=='string'||!note.trim()||object?.metadata?.reconstructionUncertainty!==note)
  throw Error('This reconstruction note changed. Reopen the review and try again.');
 const {reconstructionUncertainty,reconstructionReviewHistory=[],...metadata}=object.metadata;
 if(!Array.isArray(reconstructionReviewHistory))throw Error('The reconstruction review history is not an array.');
 return {...metadata,reconstructionReviewHistory:[...reconstructionReviewHistory,{note:reconstructionUncertainty,resolution}]};
}
