/* extension.js
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

/* exported init */

/* TODO: 
 * Pseudocode: when enabled, start watching the theme_conf directory for changes, then on file change, reload the contents of the directory (both external and 
 * themes.json, if one of the files change cancel the operation and start it again), then update the gnome theme settings based on the files selected
 * when disabled, it cleans up the file monitor, and if its currently loading a file, cancel it, and don't update anything in gsettings
 * Enable: 
  * start file monitor, save it to current instance of extension
   * In said file monitor, after a file change has occurred, cancel and clean up whatever file loading operation may be taking place, and then start it again
    * after the file has been loaded, clean up the file loader, run a function that takes the input, operates on it, and changes the theme.
   * 
 * Disable: 
  * stop the file monitor, clean it up, then stop whatever file loader may be running, and prevent the execution of the function
 */

/* More javascript like pseudocode
 * enable() {
     this.themeConfFolder = Gio.File.new_for_path("~/.config/theme_conf/");
     this.themeExternal = Gio.File.new_for_path("~/.config/theme_conf/external");
     this.themeJSON = Gio.File.new_for_path("~/.config/theme_conf/themes.json");
     this.monitoring = new Gio.Cancellable();
     this.themeMonitor = themeConfFolder.monitor(Gio.FileMonitorFlags.WATCH_MOVES, monitoring);
     try {
         this.themeMonitor.connect('changed', (_fileMonitor, file, otherFile, eventType) => {

             try {
                 // get the contents
                 let [ok, contents, _] = await this.themeJSON.load_contents_async(null);
                 if (!ok) {
                     throw new Error("could not load the file");
                 }

                 // operations on themeJSON
                 let themeOptions = JSON.parse(ByteArray.toString(contents));
                 if (themeOptions["default"] == "external") {

                     // get external contents
                     let [ok, contents, _] = await this.themeExternal.load_contents_async(null); 
                     if (!ok) {
                         throw new Error("could not load the file");
                     }
                     themeOptions["default"] = ByteArray.toString(contents);
                 }
                 let themeName = themeOptions[themeOptions["default"]];
                 // test case, zorin purple dark would be used if this doesn't work
                 let gtkThemeName = "ZorinPurple-Dark";
                 let wallpaper = null;
                 let blur = 0;
                 let gnomeTrans = 1;
                 if (themeName) {
                     gtkThemeName = themeName["rest"] || themeName["gtk_theme"] || themeName;
                     wallpaper = themeName["wallpaper_path"];
                     blur = themeName["blur"];
                     gnomeTrans = themeName["wm_transparent"];
                 }

                 /// set the settings with gsettings schemas
                 
                 // grab the system settings
                 let interface = Gio.Settings({ schema_id: "org.gnome.desktop.interface" });
                 let background = Gio.Settings({ schema_id: "org.gnome.desktop.background" });

                 // set the theme
                 interface.set_string("gtk-theme", gtkThemeName); 

                 // set the color scheme (whether the system is dark mode or light mode) and the wallpaper
                 interface.set_string("color-scheme", themeName["dark_mode"] ? "prefer-dark" : "prefer-light"); 
                 background.set_string(themeName["dark_mode"] ? "picture-uri-dark" : "picture-uri", wallpaper); 

                 // Blur support WIP
             } catch (e) {
                 logError(e, "Theme Manager Extension Failed: "); 
             }
         });
     } catch (e) {
         logError(e, "Theme Manager Extension Failed: "); 
     }
 }
 * disable () {
     this.monitoring.cancel();
     if (this.monitoring.cancelled()) {
         this.themeMonitor = null;
         this.themeConfFolder = null;
         this.themeExternal = null;
         this.themeJSON = null;
     }
 }
 */
const Gio = imports.gi.Gio;
const ByteArray = imports.byteArray; 
const ExtensionUtils = imports.misc.extensionUtils;
const GLib = imports.gi.GLib;

Gio._promisify(Gio.File.prototype, "load_contents_async", "load_contents_finish");

async function updateTheme(themeJSON, themeExternal) {

    try {
        // get the contents
        let [themeContents, _] = await themeJSON.load_contents_async(null);

        // operations on themeJSON
        let themeOptions = JSON.parse(themeContents);
        if (themeOptions["default"] == "external") {

            // get external contents
            let [externalContents, _] = await themeExternal.load_contents_async(null); 
            themeOptions["default"] = ByteArray.toString(externalContents).split("\n")[0];
            log(externalContents);
        }
        log(themeOptions["default"]);
        let themeName = themeOptions[themeOptions["default"]];
        let gtkThemeName = "";
        let wallpaper = null;
        let blur = 0;
        let gnomeTrans = 1;
        if (themeName) {
            gtkThemeName = themeName["rest"] || themeName["gtk_theme"] || themeName;
            wallpaper = themeName["wallpaper_path"];
            blur = themeName["blur"];
            gnomeTrans = themeName["wm_transparent"];
        }

        /// set the settings with gsettings schemas

        // grab the system settings
        let desktopInterface = new Gio.Settings({ schema_id: "org.gnome.desktop.interface" });
        let desktopBackground = new Gio.Settings({ schema_id: "org.gnome.desktop.background" });
        let userTheme = new Gio.Settings({ schema_id: "org.gnome.shell.extensions.user-theme" });

        // set the theme
        if (gtkThemeName) {
            desktopInterface.set_string("gtk-theme", gtkThemeName); 
            userTheme.set_string("name", gtkThemeName); 
        }

        // set the color scheme (whether the system is dark mode or light mode) and the wallpaper, default is lightmode
        desktopInterface.set_string("color-scheme", (themeName["dark_mode"] ? "prefer-dark" : "prefer-light")); 
        if (wallpaper) desktopBackground.set_string((themeName["dark_mode"] ? "picture-uri-dark" : "picture-uri"), wallpaper); 

        // Blur and Transparency support WIP
    } catch (e) {
        logError(e, "Theme Manager Extension Failed: "); 
    }
}

class Extension {
    constructor() {
    }

    // Todo for tomorrow, the contents and themeContents are actually etags and not the file contents, now i have redo the byte array stuff if i need to
    // also maybe getdata too
    async enable() {
        this.themeConfFolder = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_home_dir(), ".config", "theme_conf"]));
        this.themeExternal = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_home_dir(), ".config", "theme_conf", "external"]));
        this.themeJSON = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_home_dir(), ".config", "theme_conf", "themes.json"]));
        this.monitoring = new Gio.Cancellable();
        this.themeMonitor = this.themeConfFolder.monitor(Gio.FileMonitorFlags.WATCH_MOVES, this.monitoring);
        try {
            this.themeMonitor.connect('changed', async (_fileMonitor, file, otherFile, eventType) => {
                await updateTheme(this.themeJSON, this.themeExternal);
            });
        } catch (e) {
            logError(e, "Theme Manager Extension Failed: "); 
        }
        updateTheme(this.themeJSON, this.themeExternal);
    }

    disable() {
        this.monitoring.cancel();
        if (this.monitoring.cancelled()) {
            this.themeMonitor = null;
            this.themeConfFolder = null;
            this.themeExternal = null;
            this.themeJSON = null;
        }
    }
}

function init() {
    return new Extension();
}
