/**
 * Modal used by every sheet and dialog in the mobile app.
 *
 * On Android and iOS this is exactly React Native's Modal. The web build uses
 * FrameModal.web.tsx instead, which keeps the modal inside the phone frame.
 */
export { Modal as FrameModal } from 'react-native';
