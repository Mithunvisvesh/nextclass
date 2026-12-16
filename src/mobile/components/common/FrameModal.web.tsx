import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal, ModalProps, StyleSheet, View } from 'react-native';
import { useTheme } from '../../../theme/theme';

/** Open modals, bottom to top; only the top one reacts to Escape. */
const openStack: { close: () => void }[] = [];

/** Id of the element (the phone frame in App.tsx) that modals are drawn into on the web. */
export const MODAL_HOST_ID = 'nc-modal-host';

/**
 * Web version of FrameModal.
 *
 * React Native's Modal renders into document.body on the web, so sheets and
 * dialogs covered the whole browser window instead of the phone frame. This
 * draws them inside the frame element instead, covering just the app.
 * Without that element (e.g. in tests) it falls back to the normal Modal.
 */
export const FrameModal: React.FC<ModalProps> = props => {
  const { visible, transparent, onRequestClose, children } = props;
  const { colors } = useTheme();
  // Looked up after mount: on the first render the frame element may not be
  // in the document yet. `undefined` = not looked up yet, `null` = no frame.
  const [host, setHost] = useState<HTMLElement | null | undefined>(undefined);
  useEffect(() => {
    setHost(document.getElementById(MODAL_HOST_ID));
  }, []);

  // The latest close handler, read at key time: callers often pass a new
  // function each render, and re-registering would reorder the stack.
  const onCloseRef = useRef(onRequestClose);
  onCloseRef.current = onRequestClose;

  // Escape closes the top-most open modal only (a dropdown opened from a form
  // closes, the form stays), as with the standard web Modal.
  useEffect(() => {
    if (!visible || !host) return;
    const entry = { close: () => onCloseRef.current?.({} as never) };
    openStack.push(entry);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openStack[openStack.length - 1] === entry) entry.close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      openStack.splice(openStack.indexOf(entry), 1);
    };
  }, [visible, host]);

  if (host === null) return <Modal {...props} />;
  if (!visible || host === undefined) return null;

  return createPortal(
    <View
      accessibilityViewIsModal
      role="dialog"
      aria-modal
      style={[styles.layer, !transparent && { backgroundColor: colors.background }]}
    >
      {children}
    </View>,
    host
  );
};

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    display: 'flex',
    flexDirection: 'column',
  },
});
