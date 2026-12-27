import { ChannelRenderer, type ChannelRendererProps } from './ChannelRenderer.js';
import { GridRenderer } from './layouts/GridRenderer.js';
import { ScrollRenderer } from './layouts/ScrollRenderer.js';

/** A channel with its layout's renderer (see specs/07-channels.md#layout). */
export function ChannelView(props: ChannelRendererProps) {
  switch (props.channel.layout) {
    case 'scroll':
      return <ScrollRenderer {...props} />;
    case 'grid':
      return <GridRenderer {...props} />;
    default:
      return <ChannelRenderer {...props} />;
  }
}
