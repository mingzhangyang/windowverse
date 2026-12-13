# 协作约定

写给在本仓库工作的人和编码代理。

## 大文件放 GitHub Release 附件

视频、音频、压缩包和其他超过 1 MB 的文件不提交进 git。把它们上传为 GitHub Release 附件，文档里链接下载地址：

`https://github.com/mingzhangyang/windowverse/releases/download/<标签>/<文件名>`

- 每个里程碑一个 Release，标签名为 `media-<里程碑>`，例如 [`media-u26`](https://github.com/mingzhangyang/windowverse/releases/tag/media-u26)。创建时加 `--prerelease`，避免被当成产品版本。只加 `--latest=false` 不够：仓库里没有其他正式 Release 时，GitHub 仍会把最新创建的那个显示为 Latest。
- Release 说明里写清每个文件的内容、规格和渲染它的提交。
- 标签指向 main 上的提交，不要指向曾经提交过这些文件的 PR 分支。clone 会下载标签，标签能追溯到的大文件也会一起被下载。
- 上传后重新下载，核对 sha256 一致，再从 git 删除。
- README 里内联显示的图片留在仓库，单张压到 1 MB 以内。窗格这类细节多的图保持原分辨率、不做色度抽样，靠降低 JPEG 质量控制体积。
- PR 用 squash 合并。中间提交里加过又删掉的大文件不会进入 main 的历史。

```sh
# --target 要写完整的 40 位 SHA，短 SHA 会被拒绝
gh release create media-u27 --target "$(git rev-parse origin/main)" --title "U27 · 实验视频" \
  --notes-file notes.md --prerelease a.mp4 b.mp4
gh release upload media-u27 c.mp4   # 追加文件
```
