import {
  errorCodes,
  isErrorWithCode,
  pick,
} from '@react-native-documents/picker';
import React from 'react';
import {Alert, Pressable, StyleSheet, Text} from 'react-native';
import {launchCamera, launchImageLibrary} from 'react-native-image-picker';
import type {ImagePickerResponse} from 'react-native-image-picker';
import {useField} from '../../state/formStore';
import {toast} from '../../state/toastStore';
import {colors} from '../../theme';
import {Icon} from '../Icon';
import {FieldShell, fieldStyles} from './FieldShell';

export type PickedFile = {uri: string; name: string; type?: string | null};

type FileFieldProps = {
  name: string;
  label?: string;
  multiple?: boolean;
  imagesOnly?: boolean;
};

const NO_FILES: PickedFile[] = [];

export function FileField({name, label, multiple, imagesOnly}: FileFieldProps) {
  const [files, setFiles] = useField<PickedFile[]>(name, NO_FILES);

  const add = (picked: PickedFile[]) => {
    if (picked.length) {
      setFiles(multiple ? [...files, ...picked] : picked.slice(0, 1));
    }
  };

  const addImages = (result: ImagePickerResponse) => {
    if (result.errorCode) {
      toast(result.errorMessage ?? 'Could not open the camera or photos');
      return;
    }
    add(
      (result.assets ?? []).flatMap(({uri, fileName, type}) =>
        uri ? [{uri, name: fileName ?? 'Photo', type}] : [],
      ),
    );
  };

  const takePhoto = async () =>
    addImages(await launchCamera({mediaType: 'photo', quality: 0.7}));

  const choosePhotos = async () =>
    addImages(
      await launchImageLibrary({
        mediaType: imagesOnly ? 'photo' : 'mixed',
        quality: 0.7,
        selectionLimit: multiple ? 0 : 1,
      }),
    );

  const chooseDocument = async () => {
    try {
      const picked = await pick({allowMultiSelection: multiple ?? false});
      add(
        picked.map(file => ({
          uri: file.uri,
          name: file.name ?? 'Document',
          type: file.type,
        })),
      );
    } catch (error) {
      const cancelled =
        isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED;
      if (!cancelled) {
        toast('Could not open the document picker');
      }
    }
  };

  // Android alerts show at most three buttons; tapping outside cancels.
  const chooseSource = () =>
    Alert.alert(
      label ?? 'Add file',
      undefined,
      [
        imagesOnly
          ? {text: 'Cancel', style: 'cancel' as const}
          : {text: 'Document', onPress: chooseDocument},
        {text: 'Photos', onPress: choosePhotos},
        {text: 'Camera', onPress: takePhoto},
      ],
      {cancelable: true},
    );

  return (
    <FieldShell label={label}>
      <Pressable
        accessibilityLabel={`${label ?? 'File'}: add`}
        accessibilityRole="button"
        onPress={chooseSource}
        style={[fieldStyles.control, styles.control]}>
        <Icon color={colors.accent} name="plus" size={18} />
        <Text style={styles.action}>
          {files.length && !multiple ? 'Replace file' : 'Add file or photo'}
        </Text>
      </Pressable>
      {files.map((file, index) => (
        <Pressable
          accessibilityLabel={`Remove ${file.name}`}
          accessibilityRole="button"
          key={`${file.uri}-${index}`}
          onPress={() => setFiles(files.filter((_, i) => i !== index))}
          style={styles.file}>
          <Text numberOfLines={1} style={styles.fileName}>
            {file.name}
          </Text>
          <Text style={styles.remove}>Remove</Text>
        </Pressable>
      ))}
    </FieldShell>
  );
}

const styles = StyleSheet.create({
  control: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'flex-start',
  },
  action: {color: colors.accent, fontSize: 14, fontWeight: '700'},
  file: {flexDirection: 'row', gap: 8, paddingVertical: 8},
  fileName: {color: colors.text, flex: 1, fontSize: 13},
  remove: {color: colors.redSoft, fontSize: 13},
});
