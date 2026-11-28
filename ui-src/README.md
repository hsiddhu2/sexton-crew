# ui-src

Source of the Sexton Vigil page. It builds to one ES module, `../ui/dist/index.mjs`, and the built file is committed. The gateway never reads this folder.

Install with `npm install --legacy-peer-deps`. The `.npmrc` here sets that flag, because the peer dependency `@kirocrew/app-sdk` of the Kiro Crew scaffold is not on npm. The SDK is left external in the build.

The page is built in a later stage. This folder holds only the project files for now.
