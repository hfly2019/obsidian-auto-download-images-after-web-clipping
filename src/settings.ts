import { App, PluginSettingTab, Setting } from 'obsidian';
import type AutoDownloadAttachmentsPlugin from './main';
import {
  AttachmentPathMode,
  CompressionFormat,
  DEFAULT_SETTINGS,
  Language,
} from './types';
import {
  TRANSLATIONS,
  TranslationMap,
  detectObsidianLang,
} from './i18n';
import { buildTemplatePreview } from './template';

export { DEFAULT_SETTINGS, TRANSLATIONS, detectObsidianLang };
export type { AutoDownloadSettings, AttachmentPathMode, Language } from './types';
export type { TranslationMap } from './i18n';

export class AutoDownloadSettingTab extends PluginSettingTab {
  plugin: AutoDownloadAttachmentsPlugin;

  constructor(app: App, plugin: AutoDownloadAttachmentsPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  get t(): TranslationMap {
    const { language } = this.plugin.settings;
    const lang = language === 'auto' ? detectObsidianLang() : language;
    return TRANSLATIONS[lang] ?? TRANSLATIONS['en']!;
  }

  private renderPreview(template: string, t: TranslationMap, mode: 'filename' | 'path'): string {
    return buildTemplatePreview(template, mode, {
      noteNamePlaceholder: t.previewNoteName,
      notePathPlaceholder: t.previewNotePath,
      keepSpaces: this.plugin.settings.keepOriginalNoteName,
    });
  }

  private attachPreview(settingEl: HTMLElement, text: string): HTMLElement {
    let el = settingEl.querySelector<HTMLElement>('.auto-dl-live-preview');
    if (!el) {
      el = settingEl.doc.createElement('div');
      el.className = 'auto-dl-live-preview';
      const desc = settingEl.querySelector('.setting-item-description');
      if (desc?.parentNode) {
        desc.parentNode.insertBefore(el, desc.nextSibling);
      } else {
        settingEl.appendChild(el);
      }
    }
    el.textContent = text;
    return el;
  }

  display(): void {
    const { containerEl } = this;
    const t = this.t;
    containerEl.empty();

    new Setting(containerEl).setName(t.settingTitle).setHeading();

    // ── General & Watching ──────────────────────────────────────────────
    new Setting(containerEl).setName(t.sectionGeneral).setHeading();

    new Setting(containerEl)
      .setName(t.langSettingName)
      .setDesc(t.langSettingDesc)
      .addDropdown(drop => {
        drop
          .addOption('auto', t.langAuto)
          .addOption('en', t.langEn)
          .addOption('zh', t.langZh)
          .setValue(this.plugin.settings.language)
          .onChange(async (value) => {
            this.plugin.settings.language = value as Language;
            await this.plugin.saveSettings();
            this.display();
          });
      });

    new Setting(containerEl)
      .setName(t.folderSettingName)
      .setDesc(t.folderSettingDesc)
      .addTextArea(text => {
        text
          .setPlaceholder(t.folderPlaceholder)
          .setValue(this.plugin.settings.watchFolders)
          .onChange(async (value) => {
            this.plugin.settings.watchFolders = value;
            await this.plugin.saveSettings();
          });
        text.inputEl.rows = 4;
        text.inputEl.addClass('auto-dl-folder-input');
        text.inputEl.parentElement?.addClass('auto-dl-folder-input-container');
      });

    new Setting(containerEl)
      .setName(t.excludeFolderSettingName)
      .setDesc(t.excludeFolderSettingDesc)
      .addTextArea(text => {
        text
          .setPlaceholder(t.excludeFolderPlaceholder)
          .setValue(this.plugin.settings.excludeFolders)
          .onChange(async (value) => {
            this.plugin.settings.excludeFolders = value;
            await this.plugin.saveSettings();
          });
        text.inputEl.rows = 3;
        text.inputEl.addClass('auto-dl-folder-input');
        text.inputEl.parentElement?.addClass('auto-dl-folder-input-container');
      });

    new Setting(containerEl)
      .setName(t.autoWatchCreateSettingName)
      .setDesc(t.autoWatchCreateSettingDesc)
      .addToggle(toggle => {
        toggle
          .setValue(this.plugin.settings.autoWatchOnCreate)
          .onChange(async (value) => {
            this.plugin.settings.autoWatchOnCreate = value;
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName(t.delaySettingName)
      .setDesc(t.delaySettingDesc)
      .addText(text => {
        text
          .setPlaceholder('2000')
          .setValue(String(this.plugin.settings.delayMs))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (!Number.isNaN(n) && n >= 0) {
              this.plugin.settings.delayMs = n;
              await this.plugin.saveSettings();
            }
          });
        text.inputEl.type = 'number';
        text.inputEl.addClass('auto-dl-delay-input');
      });

    // ── Save Location & Naming ──────────────────────────────────────────
    new Setting(containerEl).setName(t.sectionStorage).setHeading();

    new Setting(containerEl)
      .setName(t.pathModeSettingName)
      .setDesc(t.pathModeSettingDesc)
      .addDropdown(drop => {
        drop
          .addOption('obsidian', t.pathModeObsidian)
          .addOption('custom', t.pathModeCustom)
          .addOption('samename', t.pathModeSameName)
          .addOption('customTemplate', t.pathModeCustomTemplate)
          .setValue(this.plugin.settings.attachmentPathMode)
          .onChange(async (value) => {
            this.plugin.settings.attachmentPathMode = value as AttachmentPathMode;
            await this.plugin.saveSettings();
            this.display();
          });
      });

    if (this.plugin.settings.attachmentPathMode === 'custom') {
      new Setting(containerEl)
        .setName(t.customFolderSettingName)
        .setDesc(t.customFolderSettingDesc)
        .addText(text => {
          text
            .setPlaceholder(t.customFolderPlaceholder)
            .setValue(this.plugin.settings.customAttachmentFolder)
            .onChange(async (value) => {
              this.plugin.settings.customAttachmentFolder = value.trim() || 'attachments';
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass('auto-dl-custom-folder-input');
        });
    }

    if (this.plugin.settings.attachmentPathMode === 'customTemplate') {
      const pathTemplateSetting = new Setting(containerEl)
        .setName(t.customTemplateFolderSettingName)
        .setDesc(t.customTemplateFolderSettingDesc)
        .addText(text => {
          text
            .setPlaceholder(t.customTemplateFolderPlaceholder)
            .setValue(this.plugin.settings.customTemplateFolder)
            .onChange(async (value) => {
              this.plugin.settings.customTemplateFolder =
                value.trim() || DEFAULT_SETTINGS.customTemplateFolder;
              await this.plugin.saveSettings();
              this.attachPreview(
                pathTemplateSetting.settingEl,
                t.previewLabel(this.renderPreview(this.plugin.settings.customTemplateFolder, t, 'path'))
              );
            });
          text.inputEl.addClass('auto-dl-template-folder-input');
        });
      this.attachPreview(
        pathTemplateSetting.settingEl,
        t.previewLabel(this.renderPreview(this.plugin.settings.customTemplateFolder, t, 'path'))
      );
    }

    const nameSetting = new Setting(containerEl)
      .setName(t.imageNameTemplateSettingName)
      .setDesc(t.imageNameTemplateSettingDesc)
      .addText(text => {
        text
          .setPlaceholder(t.imageNameTemplatePlaceholder)
          .setValue(this.plugin.settings.imageNameTemplate)
          .onChange(async (value) => {
            this.plugin.settings.imageNameTemplate =
              value.trim() || DEFAULT_SETTINGS.imageNameTemplate;
            await this.plugin.saveSettings();
            this.attachPreview(
              nameSetting.settingEl,
              t.previewLabel(this.renderPreview(this.plugin.settings.imageNameTemplate, t, 'filename'))
            );
          });
        text.inputEl.addClass('auto-dl-image-name-input');
      });
    this.attachPreview(
      nameSetting.settingEl,
      t.previewLabel(this.renderPreview(this.plugin.settings.imageNameTemplate, t, 'filename'))
    );

    new Setting(containerEl)
      .setName(t.keepOriginalNameSettingName)
      .setDesc(t.keepOriginalNameSettingDesc)
      .addToggle(toggle => {
        toggle
          .setValue(this.plugin.settings.keepOriginalNoteName)
          .onChange(async (value) => {
            this.plugin.settings.keepOriginalNoteName = value;
            await this.plugin.saveSettings();
            this.display();
          });
      });

    new Setting(containerEl)
      .setName(t.dedupSettingName)
      .setDesc(t.dedupSettingDesc)
      .addToggle(toggle => {
        toggle
          .setValue(this.plugin.settings.deduplicateByHash)
          .onChange(async (value) => {
            this.plugin.settings.deduplicateByHash = value;
            await this.plugin.saveSettings();
          });
      });

    // ── Network & Filtering ─────────────────────────────────────────────
    new Setting(containerEl).setName(t.sectionNetwork).setHeading();

    new Setting(containerEl)
      .setName(t.ignoreDomainsSettingName)
      .setDesc(t.ignoreDomainsSettingDesc)
      .addTextArea(text => {
        text
          .setPlaceholder(t.ignoreDomainsPlaceholder)
          .setValue(this.plugin.settings.ignoreDomains)
          .onChange(async (value) => {
            this.plugin.settings.ignoreDomains = value;
            await this.plugin.saveSettings();
          });
        text.inputEl.rows = 3;
        text.inputEl.addClass('auto-dl-folder-input');
        text.inputEl.parentElement?.addClass('auto-dl-folder-input-container');
      });

    new Setting(containerEl)
      .setName(t.minBytesSettingName)
      .setDesc(t.minBytesSettingDesc)
      .addText(text => {
        text
          .setPlaceholder('256')
          .setValue(String(this.plugin.settings.minImageBytes))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (!Number.isNaN(n) && n >= 0) {
              this.plugin.settings.minImageBytes = n;
              await this.plugin.saveSettings();
            }
          });
        text.inputEl.type = 'number';
        text.inputEl.addClass('auto-dl-number-input');
      });

    new Setting(containerEl)
      .setName(t.maxSizeMBSettingName)
      .setDesc(t.maxSizeMBSettingDesc)
      .addText(text => {
        text
          .setPlaceholder('25')
          .setValue(String(this.plugin.settings.maxImageSizeMB))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (!Number.isNaN(n) && n >= 1 && n <= 200) {
              this.plugin.settings.maxImageSizeMB = n;
              await this.plugin.saveSettings();
            }
          });
        text.inputEl.type = 'number';
        text.inputEl.addClass('auto-dl-number-input');
      });

    new Setting(containerEl)
      .setName(t.timeoutSettingName)
      .setDesc(t.timeoutSettingDesc)
      .addText(text => {
        text
          .setPlaceholder('15000')
          .setValue(String(this.plugin.settings.requestTimeoutMs))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (!Number.isNaN(n) && n >= 1000 && n <= 120000) {
              this.plugin.settings.requestTimeoutMs = n;
              await this.plugin.saveSettings();
            }
          });
        text.inputEl.type = 'number';
        text.inputEl.addClass('auto-dl-number-input');
      });

    new Setting(containerEl)
      .setName(t.concurrencySettingName)
      .setDesc(t.concurrencySettingDesc)
      .addText(text => {
        text
          .setPlaceholder('3')
          .setValue(String(this.plugin.settings.downloadConcurrency))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (!Number.isNaN(n) && n >= 1 && n <= 10) {
              this.plugin.settings.downloadConcurrency = n;
              await this.plugin.saveSettings();
            }
          });
        text.inputEl.type = 'number';
        text.inputEl.addClass('auto-dl-number-input');
      });

    // ── Extra Image Sources ─────────────────────────────────────────────
    new Setting(containerEl).setName(t.sectionExtraSources).setHeading();

    new Setting(containerEl)
      .setName(t.localizeFrontmatterSettingName)
      .setDesc(t.localizeFrontmatterSettingDesc)
      .addToggle(toggle => {
        toggle
          .setValue(this.plugin.settings.localizeFrontmatterImages)
          .onChange(async (value) => {
            this.plugin.settings.localizeFrontmatterImages = value;
            await this.plugin.saveSettings();
            this.display();
          });
      });

    if (this.plugin.settings.localizeFrontmatterImages) {
      new Setting(containerEl)
        .setName(t.frontmatterPropsSettingName)
        .setDesc(t.frontmatterPropsSettingDesc)
        .addText(text => {
          text
            .setPlaceholder(t.frontmatterPropsPlaceholder)
            .setValue(this.plugin.settings.frontmatterImageProps)
            .onChange(async (value) => {
              this.plugin.settings.frontmatterImageProps = value;
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass('auto-dl-template-folder-input');
        });
    }

    new Setting(containerEl)
      .setName(t.localizeBase64SettingName)
      .setDesc(t.localizeBase64SettingDesc)
      .addToggle(toggle => {
        toggle
          .setValue(this.plugin.settings.localizeBase64Images)
          .onChange(async (value) => {
            this.plugin.settings.localizeBase64Images = value;
            await this.plugin.saveSettings();
          });
      });

    // ── Image Compression (Optional) ────────────────────────────────────
    new Setting(containerEl).setName(t.sectionCompression).setHeading();

    new Setting(containerEl)
      .setName(t.enableCompressionSettingName)
      .setDesc(t.enableCompressionSettingDesc)
      .addToggle(toggle => {
        toggle
          .setValue(this.plugin.settings.enableCompression)
          .onChange(async (value) => {
            this.plugin.settings.enableCompression = value;
            await this.plugin.saveSettings();
            this.display();
          });
      });

    if (this.plugin.settings.enableCompression) {
      new Setting(containerEl)
        .setName(t.compressionFormatSettingName)
        .setDesc(t.compressionFormatSettingDesc)
        .addDropdown(drop => {
          drop
            .addOption('webp', 'WebP')
            .addOption('jpeg', 'JPEG')
            .setValue(this.plugin.settings.compressionFormat)
            .onChange(async (value) => {
              this.plugin.settings.compressionFormat = value as CompressionFormat;
              await this.plugin.saveSettings();
            });
        });

      new Setting(containerEl)
        .setName(t.compressionQualitySettingName)
        .setDesc(t.compressionQualitySettingDesc)
        .addText(text => {
          text
            .setPlaceholder('85')
            .setValue(String(this.plugin.settings.compressionQuality))
            .onChange(async (value) => {
              const n = parseInt(value, 10);
              if (!Number.isNaN(n) && n >= 10 && n <= 100) {
                this.plugin.settings.compressionQuality = n;
                await this.plugin.saveSettings();
              }
            });
          text.inputEl.type = 'number';
          text.inputEl.addClass('auto-dl-number-input');
        });

      new Setting(containerEl)
        .setName(t.compressionMaxWidthSettingName)
        .setDesc(t.compressionMaxWidthSettingDesc)
        .addText(text => {
          text
            .setPlaceholder('0')
            .setValue(String(this.plugin.settings.compressionMaxWidth))
            .onChange(async (value) => {
              const n = parseInt(value, 10);
              if (!Number.isNaN(n) && n >= 0 && n <= 16384) {
                this.plugin.settings.compressionMaxWidth = n;
                await this.plugin.saveSettings();
              }
            });
          text.inputEl.type = 'number';
          text.inputEl.addClass('auto-dl-number-input');
        });
    }

    // ── Menus & Actions ─────────────────────────────────────────────────
    new Setting(containerEl).setName(t.sectionActions).setHeading();

    new Setting(containerEl)
      .setName(t.contextMenuSettingName)
      .setDesc(t.contextMenuSettingDesc)
      .addToggle(toggle => {
        toggle
          .setValue(this.plugin.settings.enableContextMenu)
          .onChange(async (value) => {
            this.plugin.settings.enableContextMenu = value;
            await this.plugin.saveSettings();
          });
      });
  }
}
