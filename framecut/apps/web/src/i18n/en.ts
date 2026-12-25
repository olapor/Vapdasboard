import type { Messages } from './es';

export const en: Messages = {
  languageName: 'English',
  language: 'Language',
  metaDescription: 'Video editor in your browser.',
  close: 'Close',
  cancel: 'Cancel',
  retry: 'Try again',
  reload: 'Reload',
  goToProjects: 'Go to Projects',
  nameRequired: 'The name can’t be empty.',
  fps: (value) => `${value} fps`,

  notFound: {
    title: 'This page doesn’t exist',
    body: 'Check the address or go back to your projects.',
  },
  crash: {
    title: 'Something went wrong on this screen',
    body: 'Everything already saved is still in this browser.',
  },

  formats: {
    hd: 'Landscape HD',
    uhd: 'Landscape 4K',
    vertical: 'Vertical',
    square: 'Square',
    portrait: 'Portrait',
    custom: 'Custom',
  },

  projects: {
    title: 'Projects',
    create: 'New project',
    loading: 'Loading projects…',
    storageBlocked:
      'This browser doesn’t allow access to its storage, so projects can’t be shown or saved. This usually happens in private windows.',
    emptyTitle: 'Create your first project',
    emptyBody: 'Choose the format and frame rate. You can change them later in the editor.',
    localOnly: 'Projects are saved only in this browser. If you clear its data, they are lost.',
    modified: 'Modified',
    options: (name) => `Options for ${name}`,
    rename: 'Rename',
    duplicate: 'Duplicate',
    remove: 'Delete',
    copySuffix: ' (copy)',
    renameFailed: (name) => `Couldn’t rename “${name}”.`,
    duplicateFailed: (name) => `Couldn’t duplicate “${name}”.`,
    removeFailed: (name) => `Couldn’t delete “${name}”.`,
    confirmTitle: (name) => `Delete “${name}”?`,
    confirmBody: 'It will be removed from this browser and can’t be recovered.',
    confirmAction: 'Delete project',
  },

  form: {
    name: 'Name',
    saveName: 'Save name',
    untitled: 'Untitled project',
    format: 'Format',
    frameRate: 'Frames per second',
    nameMissing: 'Enter a name for the project.',
    createFailed: 'Couldn’t save the project in this browser. Check the free space.',
    creating: 'Creating…',
    submit: 'Create project',
  },

  editor: {
    title: 'Editor',
    opening: 'Opening project…',
    backToProjects: 'Back to Projects',
    projectName: 'Project name',
    missingTitle: 'This project isn’t in this browser',
    missingBody:
      'It may have been deleted or created on another device. Projects are saved only where they are created.',
    invalidTitle: 'This project can’t be opened',
    invalidBody: 'Its data is damaged. Nothing has been changed.',
    newerTitle: 'This project was saved with a newer version',
    newerBody: 'Reload the page to update FRAMECUT and open it.',
    storageTitle: 'Storage can’t be accessed',
    storageBody:
      'This browser doesn’t allow reading saved projects. This usually happens in private windows.',
    save: { saved: 'Saved', saving: 'Saving…', unsaved: 'Not saved' },
    conflict: 'This project was changed or deleted in another tab. Edits made here won’t be saved.',
    loadSaved: 'Load the saved version',
    saveFailed: 'Your latest changes couldn’t be saved. Free up some space and try again.',
    undo: 'Undo',
    redo: 'Redo',
    historyAction: (action, command) => `${action}: ${command}`,
    commands: {
      'project.rename': 'rename project',
      'project.updateSettings': 'change project settings',
      'assets.add': 'import media',
      'assets.remove': 'remove media',
    },
    panels: 'Panels',
    resetLayout: 'Reset layout',
    resize: {
      timeline: 'Resize timeline height',
      media: 'Resize Media width',
      inspector: 'Resize Inspector width',
    },
  },

  shortcuts: {
    title: 'Keyboard shortcuts',
    or: ' or ',
    shiftKey: 'Shift',
    labels: {
      undo: 'Undo',
      redo: 'Redo',
      'toggle-media': 'Show or hide Media',
      'toggle-inspector': 'Show or hide Inspector',
      'toggle-timeline': 'Show or hide Timeline',
      'next-panel': 'Go to next panel',
      'previous-panel': 'Go to previous panel',
      help: 'Show keyboard shortcuts',
    },
  },

  media: {
    title: 'Media',
    empty: 'This project has no media',
    emptyHint: 'Import video, audio or images, or drag them here.',
    import: 'Import',
    dropHint: 'Drop the files to import them',
    list: 'Project files',
    kinds: { video: 'Video', audio: 'Audio', image: 'Image' },
    missing: 'File not available',
    importing: (name) => `Importing ${name}`,
    cancelImport: (name) => `Cancel import of ${name}`,
    dismiss: (name) => `Dismiss notice for ${name}`,
    noAudio: (codec) => `Imported without sound: this browser can’t read its audio (${codec}).`,
    errors: {
      'unsupported-file': () => 'This isn’t a supported video, audio or image file.',
      'unsupported-codec': (codec) =>
        `This browser can’t read ${codec}. Convert it to H.264 or try another browser.`,
      damaged: () => 'The file is damaged or incomplete.',
      'too-large': () => 'It’s too large: the maximum is 4 GB, or 16,384 pixels per side.',
      'too-long': () => 'It’s too long: the maximum is 6 hours.',
      'storage-full': () => 'There’s no space left in this browser to save it.',
    },
    remove: 'Remove from project',
    details: {
      type: 'Type',
      duration: 'Duration',
      size: 'Size',
      dimensions: 'Dimensions',
      frameRate: 'Frames per second',
      videoCodec: 'Video codec',
      audio: 'Audio',
      none: 'No audio',
      channels: { 1: 'mono', 2: 'stereo' },
      manyChannels: (count) => `${count} channels`,
    },
  },

  monitor: {
    title: 'Monitor',
    emptyFrame: (width, height, color) =>
      `Empty frame, ${width} by ${height} pixels, ${color} background`,
  },

  timeline: {
    title: 'Timeline',
    tracks: 'Tracks',
    kinds: { video: 'Video', audio: 'Audio', text: 'Text' },
    empty: 'The tracks are empty. This version can’t add clips yet.',
  },

  inspector: {
    title: 'Inspector',
    projectSettings: 'Project settings',
    width: 'Width (px)',
    height: 'Height (px)',
    background: 'Background color',
    dimensionError: (min, max) => `Use an even number between ${min} and ${max}.`,
  },
};
