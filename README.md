# GPS Explorer for Home Assistant

Home Assistant 自定义集成，无需 Docker 加载项。

## 安装

在 HACS 的「自定义仓库」中添加本仓库，类别选择 Integration（集成）。打开 GPS Explorer 详情并下载，重启 Home Assistant 后，在「设置 → 设备与服务」添加 GPS Explorer。

已有安装时，在 HACS 的 GPS Explorer 菜单中选「更新信息」（Update information），然后选「重新下载」（Redownload）。使用默认分支 `main`，下载后重启 Home Assistant 并刷新「定位分析」页面。现有集成配置可继续使用。[HACS 仪表板说明](https://www.hacs.xyz/docs/use/repositories/dashboard/)

## 配置

支持 MySQL、MariaDB 和 SQLite。使用只读账号，配置表名、时间、经纬度、可选精度字段、时间格式及数据库时区。地图显示和查询使用北京时间（UTC+8）。

## 底图

- **无底图**是默认选项。地图仍可缩放，并显示定位点、轨迹、热力图和查询结果，浏览器停止请求瓦片。
- **离线矢量地图**支持浅色极简、暗夜黑和彩色街道，优先显示中文地名。地图数据、字体和脚本均可在本地读取。浏览器需支持 WebGL 2。
- **OpenStreetMap** 使用官方 HTTPS 瓦片、浏览器常规缓存和可见署名。放大时先显示已有的低缩放级别瓦片，新瓦片到达后再更新细节。部分失败时保留可用的底图。如果一批瓦片全部失败，面板会暂停在线请求，可缩小后点击「重试 OSM 底图」。如果服务明确拒绝访问或限制频率（HTTP 401、403、429），面板会切换到无底图。[OpenStreetMap 瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)
- **自定义 XYZ 瓦片**支持获准使用的 HTTPS 栅格瓦片，或与 Home Assistant 同源的服务路径。输入含 `{z}`、`{x}` 和 `{y}` 的模板、服务要求的署名及最大原生缩放级别，并按需填写 HTTPS 署名链接。点击「应用自定义底图」。底图设置保存在当前浏览器中，瓦片模板请使用适合公开给浏览器访问的地址。

## 离线地图

1. 准备 `world.pmtiles`（全球概览，0–8 级）和 `asia.pmtiles`（亚洲详图，0–15 级）。两者均使用 Protomaps Basemap v4 数据，三种主题共用同一份地图。只有一个文件时也可打开，界面会提示可用范围。
2. 在 Home Assistant 配置目录中创建 `gps_explorer_maps`，把地图文件直接放入其中。群晖 Container Manager 用户可查看 HA 容器中 `/config` 映射的宿主机目录。目标文件为 `/config/gps_explorer_maps/world.pmtiles` 和 `/config/gps_explorer_maps/asia.pmtiles`。该目录与 HACS 安装目录分开，更新集成时可继续使用原地图包。
3. 在「定位分析 → 筛选 → 底图」中选择「离线矢量地图」。使用「读取 HA 地图包」可重新加载刚复制的文件。管理员浏览器通过 HA 按需读取当前视野的数据。外网断开时，设备仍需能访问 HA。

想先在电脑上试用时，点击「选择本机地图包」，同时选择上述两个文件即可。浏览器直接读取文件，本机选择仅在本次打开面板时有效。主题偏好保存在当前浏览器。

### 自行制备或更新地图包

在有足够内存和磁盘空间的电脑上，使用 Python 3.9 或更高版本运行仓库中的制包工具。它从官方源选择 Protomaps v4 构建，优先使用已安装的 `pmtiles`，也可以自动下载并校验固定版本的官方工具。

```sh
python tools/prepare_maps.py --output gps_explorer_maps
```

加 `--dry-run` 可根据索引估算体积，加 `--only asia` 或 `--only world` 可单独制备。默认校验并跳过已有的同名包，加 `--replace` 会在新包校验通过后替换旧包。亚洲按地理范围裁剪，包含邻近海域和部分周边地区。放大超过原生级别后仍可缩放，细节以源数据为限。视野跨出亚洲包范围时使用全球概览。

地图数据来自 [Protomaps](https://docs.protomaps.com/basemaps/downloads) 和 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。离线文件由允许区域提取的矢量数据生成。[制包工具说明](https://docs.protomaps.com/pmtiles/cli)

## 功能

支持自适应热力、网格密度、原始热力、分段轨迹、定位点聚合、日期筛选、回放和最新点闪动。每分钟全量读取缓存，播放时暂缓刷新。最新点是最后上报位置。

停留列表默认按开始时间倒序。指定时间查询会在历史记录中选中覆盖查询时刻的候选停留。没有覆盖该时刻的停留时，选中距查询时刻最近的停留。点击列表项可将地图移到该停留位置。

指定时间查询分别显示严格早于查询时刻的最近点、时间相同的全部记录和严格晚于查询时刻的最近点。橙色、绿色和紫色标记分别对应查询前、精确匹配和查询后。时间标签和闪烁标记显示在热力图上方。重合点的标签集中显示，系统开启「减少动态效果」时保留静态标记。

## 隐私与限制

定位数据由 Home Assistant 通过管理员 WebSocket 提供给面板。离线模式和无底图模式使用集成自带的前端资源，离线读图失败时仅在面板提示。选择在线底图时，瓦片服务会收到瓦片编号、访问 IP 和适用的浏览器来源信息，可据此推断当前浏览区域。Home Assistant 本地配置保存数据库连接信息，请保护配置备份。

地图使用 Web Mercator（EPSG:3857）投影，离线与 OSM 底图固定使用 WGS84 经纬度。请按原始数据选择「数据源坐标系」。选择 GCJ-02 或 BD-09 后，面板在显示时进行近似转换，数据库保留原始值。

集成支持单实例及单条数据流。多设备应使用独立表或视图。候选停留时长依据采样记录估算。

随集成分发的前端库包括 Leaflet 1.9.4、Leaflet.heat 0.2.0、Leaflet.markercluster 1.5.3、MapLibre GL JS 5.24.2、maplibre-gl-leaflet 0.1.3 和 PMTiles 4.5.0。[开源许可证](custom_components/gps_explorer/web/vendor/licenses)
