import {BLOOM_UI} from '../../theme/bloomUiTokens';
import {useBloomMotionSetting} from '../../motion/BloomMotion';
import { useA3Theme } from '../../appearance3/useAppearance3';
import { createBloomStyles } from '../../theme/createBloomStyles';
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { BloomText as Text } from './BloomText';
import { COLORS } from "../../constants/theme";
import { BLOOM_SUPPER } from "../../constants/bloomSupper";
import { useA3LegacyStyles } from '../../appearance3/compatReactiveStyles';


type BloomConfirmDialogProps = {
  visible: boolean;
  eyebrow?: string;
  title: string;
  message: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  confirmDisabled?: boolean;
  onCancel: () => void;
  onConfirm?: () => void;
};

export function BloomConfirmDialog({
  visible,
  eyebrow = "FAMILY BLOOM",
  title,
  message,
  icon = "flower-outline",
  confirmLabel = "Xác nhận",
  cancelLabel = "Giữ lại",
  destructive = false,
  loading = false,
  confirmDisabled = false,
  onCancel,
  onConfirm,
}: BloomConfirmDialogProps) {
  const __a3_styles = useA3LegacyStyles(styles);

  const { colors } = useA3Theme();
  const {enabled} = useBloomMotionSetting();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={enabled ? "fade" : "none"}
      statusBarTranslucent
      onRequestClose={() => !loading && onCancel()}
    >
      <View style={[__a3_styles.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} disabled={loading} onPress={onCancel} />
        <View style={[__a3_styles.dialog, { backgroundColor: colors.card, borderColor: colors.border, shadowColor: colors.shadow }]}>
          <View pointerEvents="none" style={__a3_styles.glowOne} />
          <View pointerEvents="none" style={__a3_styles.glowTwo} />
          <View style={[__a3_styles.iconWrap, destructive && __a3_styles.iconWrapDanger, { backgroundColor: colors.surface }]}>
            <Ionicons name={icon} size={28} color={destructive ? colors.destructive : colors.primary} />
          </View>
          <Text appearanceTone="primary" style={__a3_styles.eyebrow}>{eyebrow}</Text>
          <Text appearanceTone="primaryText" style={__a3_styles.title}>{title}</Text>
          <Text appearanceTone="secondaryText" style={__a3_styles.message}>{message}</Text>

          <View style={__a3_styles.actions}>
            <Pressable
              disabled={loading}
              onPress={onCancel}
              style={({ pressed }) => [__a3_styles.cancelButton, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && __a3_styles.pressed]}
            >
              <Ionicons name="heart-outline" size={17} color={colors.primaryText} />
              <Text appearanceTone="primaryText" style={__a3_styles.cancelText}>{cancelLabel}</Text>
            </Pressable>

            {onConfirm ? (
              <Pressable
                disabled={loading || confirmDisabled}
                onPress={onConfirm}
                style={({ pressed }) => [
                  __a3_styles.confirmButton,
                  destructive && __a3_styles.confirmButtonDanger, { backgroundColor: destructive ? colors.destructive : colors.primary },
                  (confirmDisabled || loading) && __a3_styles.disabled,
                  pressed && __a3_styles.pressed,
                ]}
              >
                {loading ? (
                  enabled ? <ActivityIndicator size="small" color={colors.onPrimary} /> : null
                ) : (
                  <Ionicons
                    name={destructive ? "trash-outline" : "checkmark-circle-outline"}
                    size={17}
                    color={colors.onPrimary}
                  />
                )}
                <Text appearanceTone="onPrimary" style={__a3_styles.confirmText}>{loading ? "Bloom đang chăm chút…" : confirmLabel}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = createBloomStyles(() => StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 26,
    backgroundColor: BLOOM_SUPPER.modal.backdrop,
  },
  dialog: {
    width: "100%",
    maxWidth: BLOOM_UI.dialog.maxWidth,
    borderRadius: BLOOM_UI.card.momentRadius,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    backgroundColor: BLOOM_SUPPER.surface.card,
    borderWidth: 1,
    borderColor: BLOOM_SUPPER.border.card,
    shadowColor: COLORS.shadow,
    shadowOpacity: 0.18,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
    overflow: "hidden",
  },
  glowOne: { position: "absolute", width: 180, height: 180, borderRadius: 90, backgroundColor: BLOOM_SUPPER.modal.glowPink, right: -74, top: -96 },
  glowTwo: { position: "absolute", width: 120, height: 120, borderRadius: 60, backgroundColor: BLOOM_SUPPER.modal.glowGold, left: -48, bottom: -56 },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surface,
    marginBottom: 14,
  },
  iconWrapDanger: { backgroundColor: COLORS.surface },
  eyebrow: { color: COLORS.primary, fontSize: 10.5, fontWeight: "900", letterSpacing: 1.1 },
  title: { marginTop: 5, color: COLORS.primaryText, fontSize: 21, lineHeight: 27, fontWeight: "900" },
  message: { marginTop: 9, color: COLORS.secondaryText, fontSize: 13.5, lineHeight: 20.5, fontWeight: "600" },
  actions: { flexDirection: "row", gap: 12, marginTop: 22 },
  cancelButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 17,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: BLOOM_SUPPER.border.card,
  },
  cancelText: { color: COLORS.primaryText, fontSize: 13, fontWeight: "900" },
  confirmButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 17,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: COLORS.primary,
  },
  confirmButtonDanger: { backgroundColor: COLORS.destructive },
  confirmText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: "900" },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.985 }] },
}));
