import type { Component, QRL } from '@qwik.dev/core';
import type { SnapBypassSignal } from '~/components/shell/snapBypass';
import type { HistoryTag } from '~/lib/history';
import type { ParamRecord } from '~/lib/types';
import { flowerWidgets } from './flower-icon/widgets';

export interface WidgetProps {
  paramKey: string;
  snapBypass: SnapBypassSignal;
  values: ParamRecord;
  extraState: ParamRecord;
  highlightTarget: number | null;
  onHighlight$: QRL<(target: number | null) => void>;
  onChangeParam$: QRL<(
    key: string, value: unknown, tag?: HistoryTag, extra?: ParamRecord
  ) => boolean | Promise<boolean>>;
}

// Keep Qwik components out of the geometry and serialization registry.
export const widgets: Record<string, Component<WidgetProps>> = {
  ...flowerWidgets,
};
