import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import angular from "angular-eslint";

export default defineConfig([globalIgnores(["**/node_modules/"]), {
    files: ["**/*.ts"],

    extends: [
        js.configs.recommended,
        tseslint.configs.recommended,
        angular.configs.tsRecommended,
    ],

    processor: angular.processInlineTemplates,

    rules: {
        "@angular-eslint/directive-selector": ["error", {
            type: "attribute",
            prefix: "app",
            style: "camelCase",
        }],

        "@angular-eslint/component-selector": ["error", {
            type: "element",
            prefix: "app",
            style: "kebab-case",
        }],

        "@angular-eslint/component-class-suffix": "off",
        // The Angular 22 migration pinned existing components to ChangeDetectionStrategy.Eager to keep
        // the pre-v22 default. Remove this once components are migrated to OnPush.
        "@angular-eslint/prefer-on-push-component-change-detection": "off",
        "@typescript-eslint/ban-ts-comment": "off",
        "@typescript-eslint/no-unused-vars": "off",
        "no-prototype-builtins": "off",

        // The @ionic/angular entry re-exports every component, which makes esbuild count all of
        // them as reachable from the initial bundle. Import each from its own subpath instead.
        "no-restricted-imports": ["error", {
            paths: [{
                name: "@ionic/angular",
                message: "Import from the component's subpath, e.g. '@ionic/angular/ion-button' or '@ionic/angular/modal-controller'.",
            }, {
                name: "@ionic/angular/lazy",
                message: "The lazy build registers every Ionic component. Use the standalone subpaths, e.g. '@ionic/angular/toast-controller'.",
            }],
        }],
    },
}, {
    files: ["**/*.html"],

    extends: [
        angular.configs.templateRecommended,
        angular.configs.templateAccessibility,
    ],

    rules: {
        "no-undefined": "error",
        "no-var": "error",
        "prefer-const": "error",
        "func-names": "error",
        "id-length": "error",
        "newline-before-return": "error",
        "space-before-blocks": "error",
        "no-alert": "error",
        "no-console": "error",
    },
}]);