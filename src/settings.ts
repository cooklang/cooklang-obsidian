import { App, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { CookView } from './cookView';
import { RECIPE_FORMATS, type RecipeFormat } from './utils/recipeFiles';

declare class CookPlugin extends Plugin {
  settings: CooklangSettings;
  reloadCookViews(): void;
}

export class CooklangSettings {
  /** Internal marker used to show release notes only once per plugin version. */
  lastSeenVersion?: string;
  pdfFontPath?: string;
  pdfBoldFontPath?: string;
  showImages: boolean = true;
  showIngredientList: boolean = true;
  showCookwareList: boolean = true;
  showTimersList: boolean = false;
  showTotalTime: boolean = true;
  showTimersInline: boolean = true;
  showQuantitiesInline: boolean = false;
  showIngredientPrepInline: boolean = false;
  timersTick: boolean = true;
  timersRing: boolean = true;
  highlightIngredientCookware: boolean = false;
  groupIngredientsBySection: boolean = false;
  defaultView: 'source' | 'preview' = 'source';
  defaultRecipeFormat: RecipeFormat = 'cook';
  showServingsScaler: boolean = true;
  twoColumnLayout: boolean = true;
  enableStepTracking: boolean = true;
  servingsLabel: string = "";
  metadataLabel: string = "";
  ingredientLabel: string = "";
  cookwareLabel: string = "";
  timersLabel: string = "";
  methodLabel: string = "";
  secondsLabel: string = "";
  minutesLabel: string = "";
  hoursLabel: string = "";
}

export class CookSettingsTab extends PluginSettingTab {
  plugin: CookPlugin;
  constructor(app: App, plugin: CookPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    let { containerEl } = this;

    containerEl.empty();

    new Setting(containerEl)
      .setName('New recipe format')
      .setDesc('Markdown recipes support Obsidian properties, search, and note embeds. Existing files are unchanged.')
      .addDropdown(dropdown => dropdown
        .addOption('cook', '.cook')
        .addOption('cook.md', '.cook.md')
        .addOption('md', '.md with recipe: true')
        .setValue(this.plugin.settings.defaultRecipeFormat)
        .onChange(async value => {
          if (!RECIPE_FORMATS.includes(value as RecipeFormat)) return;
          this.plugin.settings.defaultRecipeFormat = value as RecipeFormat;
          await this.plugin.saveData(this.plugin.settings);
        }));

    new Setting(containerEl).setName('PDF export').setHeading();
    const { settings } = this.plugin;
    const paths = this.app.vault.getFiles().map(file => file.path)
      .filter(path => /\.(ttf|otf)$/i.test(path)).sort((a, b) => a.localeCompare(b));
    const fontPicker = (key: 'pdfFontPath' | 'pdfBoldFontPath', name: string, fallback: string, desc: string) =>
      new Setting(containerEl).setName(name).setDesc(desc).addDropdown(dropdown => {
        const selected = settings[key] ?? '';
        dropdown.addOption('', fallback);
        for (const path of paths) dropdown.addOption(path, path);
        if (selected && !paths.includes(selected)) dropdown.addOption(selected, selected + ' (unavailable)');
        dropdown.setValue(selected).onChange(value => {
          settings[key] = value;
          boldPicker.setDisabled(!settings.pdfFontPath);
          return this.plugin.saveData(settings);
        });
      });
    fontPicker('pdfFontPath', 'PDF font', 'Helvetica (built-in)',
      'Copy a .ttf or .otf file into this vault and reopen settings. Only exported PDFs use this font.');
    const boldPicker = fontPicker('pdfBoldFontPath', 'PDF bold font', 'Same as PDF font',
      'Choose a bold face for your custom PDF font.').setDisabled(!settings.pdfFontPath);

    new Setting(containerEl)
      .setName('Preview Options')
      .setHeading();

    new Setting(containerEl)
      .setName('Default view')
      .setDesc('Which mode to show when a recipe opens in a new tab (e.g. selecting it in the file tree)')
      .addDropdown(dropdown => dropdown
        .addOption('source', 'Source (editor)')
        .addOption('preview', 'Preview')
        .setValue(this.plugin.settings.defaultView)
        .onChange((value: string) => {
          this.plugin.settings.defaultView = value === 'preview' ? 'preview' : 'source';
          this.plugin.saveData(this.plugin.settings);
        }));

    new Setting(containerEl)
      .setName('Show images')
      .setDesc('Show images in the recipe (see https://cooklang.org/docs/spec/#adding-pictures)')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showImages)
        .onChange((value: boolean) => {
          this.plugin.settings.showImages = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Show ingredient list')
      .setDesc('Show the list of ingredients at the top of the recipe')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showIngredientList)
        .onChange((value: boolean) => {
          this.plugin.settings.showIngredientList = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Group ingredients by section')
      .setDesc('List ingredients under each recipe section’s title (only affects recipes that use = Section headers)')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.groupIngredientsBySection)
        .onChange((value: boolean) => {
          this.plugin.settings.groupIngredientsBySection = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Highlight Ingredients & Cookware')
      .setDesc('Highlight ingredients and cookware in different colors in the method steps')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.highlightIngredientCookware)
        .onChange((value: boolean) => {
          this.plugin.settings.highlightIngredientCookware = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Servings scaler')
      .setDesc('Show a +/- control to rescale ingredient quantities by servings')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showServingsScaler)
        .onChange((value: boolean) => {
          this.plugin.settings.showServingsScaler = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Two-column layout')
      .setDesc('Show ingredients beside the steps on wide panes (stacks on narrow panes)')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.twoColumnLayout)
        .onChange((value: boolean) => {
          this.plugin.settings.twoColumnLayout = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Step tracking')
      .setDesc('Tap a step to mark it current and dim completed steps')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.enableStepTracking)
        .onChange((value: boolean) => {
          this.plugin.settings.enableStepTracking = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Show cookware list')
      .setDesc('Show the list of cookware at the top of the recipe')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showCookwareList)
        .onChange((value: boolean) => {
          this.plugin.settings.showCookwareList = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Show quantities inline')
      .setDesc('Show the ingredient quantities inline in the recipe method')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showQuantitiesInline)
        .onChange((value: boolean) => {
          this.plugin.settings.showQuantitiesInline = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Show ingredient preparations inline')
      .setDesc('Show the ingredient preparations inline in the recipe method')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showIngredientPrepInline)
        .onChange((value: boolean) => {
          this.plugin.settings.showIngredientPrepInline = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Show timers list')
      .setDesc('Show the list of timers at the top of the recipe')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showTimersList)
        .onChange((value: boolean) => {
          this.plugin.settings.showTimersList = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Inline interactive timers')
      .setDesc('Allow clicking on a time in a recipe method to start a timer')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showTimersInline)
        .onChange((value: boolean) => {
          this.plugin.settings.showTimersInline = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Show total time')
      .setDesc('Show the total of all timers at the top of the recipe')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showTotalTime)
        .onChange((value: boolean) => {
          this.plugin.settings.showTotalTime = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Running Timers Tick')
      .setDesc('Play a ticking sound while a timer is running')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.timersTick)
        .onChange((value: boolean) => {
          this.plugin.settings.timersTick = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Alarm When Timers End')
      .setDesc('Ring until all finished timer notifications are dismissed. Notifications remain visible when sound is off.')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.timersRing)
        .onChange((value: boolean) => {
          this.plugin.settings.timersRing = value;
          this.plugin.saveData(this.plugin.settings);
          this.plugin.reloadCookViews();
        }));

    new Setting(containerEl)
      .setName('Custom Labels')
      .setHeading();

    new Setting(containerEl)
      .setName("Metadata Label")
      .setDesc("Choose your label for the metadata")
      .addText((text) => text
      .setValue(this.plugin.settings.metadataLabel)
      .setPlaceholder("Metadata")
      .onChange(async (value) => {
        this.plugin.settings.metadataLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));
        
    new Setting(containerEl)
      .setName("Ingredient Label")
      .setDesc("Choose your label for the ingredients")
      .addText((text) => text
      .setValue(this.plugin.settings.ingredientLabel)
      .setPlaceholder("Ingredients")
      .onChange(async (value) => {
        this.plugin.settings.ingredientLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));

    new Setting(containerEl)
      .setName("Servings Label")
      .setDesc("Choose your label for servings")
      .addText((text) => text
      .setValue(this.plugin.settings.servingsLabel)
      .setPlaceholder("servings")
      .onChange(async (value) => {
        this.plugin.settings.servingsLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));

    new Setting(containerEl)
      .setName("Cookware Label")
      .setDesc("Choose your label for cookware")
      .addText((text) =>
      text
      .setValue(this.plugin.settings.cookwareLabel)
      .setPlaceholder("Cookware")
      .onChange(async (value) => {
        this.plugin.settings.cookwareLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));

    new Setting(containerEl)
      .setName("Timer Label")
      .setDesc("Choose your label for timers")
      .addText((text) => text
      .setValue(this.plugin.settings.timersLabel)
      .setPlaceholder("Timers")
      .onChange(async (value) => {
        this.plugin.settings.timersLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));

    new Setting(containerEl)
      .setName("Method Label")
      .setDesc("Choose your label for the cooking method")
      .addText((text) => text
      .setValue(this.plugin.settings.methodLabel)
      .setPlaceholder("Method")
      .onChange(async (value) => {
        this.plugin.settings.methodLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));

    new Setting(containerEl)
      .setName("Seconds Label")
      .setDesc("Choose your label(s) for seconds (comma separated)")
      .addText((text) => text
      .setValue(this.plugin.settings.secondsLabel)
      .setPlaceholder("s,sec,secs,second,seconds")
      .onChange(async (value) => {
        this.plugin.settings.secondsLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));

    new Setting(containerEl)
      .setName("Minutes Label")
      .setDesc("Choose your label(s) for minutes (comma separated)")
      .addText((text) => text
      .setValue(this.plugin.settings.minutesLabel)
      .setPlaceholder("m,min,mins,minute,minutes")
      .onChange(async (value) => {
        this.plugin.settings.minutesLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));

    new Setting(containerEl)
      .setName("Hours Label")
      .setDesc("Choose your label(s) for hours (comma separated)")
      .addText((text) => text
      .setValue(this.plugin.settings.hoursLabel)
      .setPlaceholder("h,hr,hrs,hour,hours")
      .onChange(async (value) => {
        this.plugin.settings.hoursLabel = value;
        this.plugin.saveData(this.plugin.settings);
        this.plugin.reloadCookViews();
      }));
  }
}
