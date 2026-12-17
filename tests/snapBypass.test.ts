// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSnapBypass, startSnapBypassDrag } from '~/components/shell/snapBypass';

function sendKey(type: 'keydown' | 'keyup', key: string, options?: KeyboardEventInit) {
  window.dispatchEvent(new KeyboardEvent(type, { ...options, key }));
}

describe('shell drag snapping bypass', () => {
  let controller: ReturnType<typeof createSnapBypass>;

  beforeEach(() => {
    controller = createSnapBypass(window);
  });

  afterEach(() => {
    controller.destroy();
  });

  it('updates a stationary drag when the combined Ctrl/Cmd state changes', () => {
    const onChange = vi.fn();
    startSnapBypassDrag(controller, { ctrlKey: false, metaKey: false }, onChange);

    sendKey('keydown', 'Control', { ctrlKey: true });
    sendKey('keydown', 'Control', { ctrlKey: true, repeat: true });
    sendKey('keydown', 'Meta', { ctrlKey: true, metaKey: true });
    sendKey('keyup', 'Control', { metaKey: true });
    sendKey('keydown', 'z', { metaKey: true });
    sendKey('keyup', 'Meta');

    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('starts with the pointer modifier and reconciles later pointer moves', () => {
    const onChange = vi.fn();
    const drag = startSnapBypassDrag(controller, { ctrlKey: true, metaKey: false }, onChange);

    sendKey('keyup', 'Control');
    expect(drag.readPointer({ ctrlKey: false, metaKey: true })).toBe(true);
    sendKey('keyup', 'Meta');

    expect(onChange.mock.calls).toEqual([[false], [false]]);
  });

  it('forgets modifier state on blur without updating the drag', () => {
    const onChange = vi.fn();
    startSnapBypassDrag(controller, { ctrlKey: true, metaKey: false }, onChange);

    window.dispatchEvent(new Event('blur'));
    expect(onChange).not.toHaveBeenCalled();

    sendKey('keydown', 'Control', { ctrlKey: true });
    sendKey('keyup', 'Control');
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('stops updating each drag when it ends and clears all on teardown', () => {
    const onEndedDrag = vi.fn();
    const endedDrag = startSnapBypassDrag(controller, { ctrlKey: false, metaKey: false }, onEndedDrag);
    const onActiveDrag = vi.fn();
    startSnapBypassDrag(controller, { ctrlKey: false, metaKey: false }, onActiveDrag);

    endedDrag.end();
    sendKey('keydown', 'Meta', { metaKey: true });
    controller.destroy();
    sendKey('keyup', 'Meta');

    expect(onEndedDrag).not.toHaveBeenCalled();
    expect(onActiveDrag.mock.calls).toEqual([[true]]);
  });
});
