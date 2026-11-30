import { renderStoryOgResponse } from '../_lib/ogMeta';

export async function onRequestGet(context) {
  const storyId = context.params?.id || '';
  return renderStoryOgResponse({
    request: context.request,
    env: context.env,
    storyId,
  });
}
