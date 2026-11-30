import { renderStoryOgResponse } from '../../_lib/ogMeta';

export async function onRequestGet(context) {
  const storyId = context.params?.storyId || '';
  const chapterId = context.params?.chapterId || '';
  return renderStoryOgResponse({
    request: context.request,
    env: context.env,
    storyId,
    chapterId,
  });
}
