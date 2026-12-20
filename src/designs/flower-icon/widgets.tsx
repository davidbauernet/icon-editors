import { component$ } from '@qwik.dev/core';
import type { WidgetProps } from '../widgets';
import type { FlowerExtraState } from './index';
import type { FlowerIconParams } from './geometry';
import { AngleDial } from './controls/AngleDial';
import { ProfileEditor } from './controls/ProfileEditor';
import { SuperPetalViewer } from './controls/SuperPetalViewer';
import { TransitionGraph } from './controls/TransitionGraph';
import './styles.css';

export const flowerWidgets = {
  'flower-angle-dial': component$<WidgetProps>((props) => (
    <AngleDial
      snapBypass={props.snapBypass}
      values={props.values as FlowerIconParams}
      highlightedPair={props.highlightTarget}
      onHighlightPair$={props.onHighlight$}
      onChange$={(next, tag) => props.onChangeParam$(props.paramKey, next, tag)}
    />
  )),
  'flower-profile-editor': component$<WidgetProps>((props) => (
    <ProfileEditor
      snapBypass={props.snapBypass}
      values={props.values as FlowerIconParams}
      lockedRatios={(props.extraState as FlowerExtraState).lockedProfileRatios}
      onChangeKeyframes$={(next, tag, locks) => props.onChangeParam$(
        props.paramKey, next, tag, locks ? { lockedProfileRatios: locks } : undefined
      )}
    />
  )),
  'flower-transition-graph': component$<WidgetProps>((props) => (
    <TransitionGraph
      snapBypass={props.snapBypass}
      values={props.values as FlowerIconParams}
      highlightedPair={props.highlightTarget}
      onHighlightPair$={props.onHighlight$}
      onChange$={(next, tag) => props.onChangeParam$(props.paramKey, next, tag)}
    />
  )),
  'flower-super-petal': component$<WidgetProps>((props) => (
    <SuperPetalViewer
      values={props.values as FlowerIconParams}
      highlightedPair={props.highlightTarget}
      onHighlightPair$={props.onHighlight$}
    />
  )),
};
