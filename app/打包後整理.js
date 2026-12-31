// 打包時自動執行（package.json 的 afterPack）：拿掉外殼框架附的範例程式，Magician 用不到。
const fs = require('fs');
const path = require('path');

exports.default = async function (context) {
  fs.rmSync(path.join(context.appOutDir, 'resources', 'default_app.asar'), { force: true });
};
