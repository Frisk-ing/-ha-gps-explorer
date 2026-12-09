# GPS Explorer for Home Assistant

Private beta, version 1.0.0. No Docker add-on required.

## 安装
HACS 自定义仓库选择 Integration，添加本仓库（私有仓库是否可访问取决于 HACS 的授权能力）。若无法访问，下载源码，将 custom_components/gps_explorer 复制到 HA /config/custom_components/，重启 HA 后添加 GPS Explorer 集成。

## 配置
支持 MySQL、MariaDB、SQLite。使用只读账号。连接示例：mysql://USER:PASSWORD@DB_HOST:3306/DB_NAME 或 sqlite:////config/location.db。配置表名、时间、经纬度、可选精度字段、时间格式及数据库时区。地图显示和查询使用 UTC+8。

## 功能
自适应热力、网格密度、原始热力、分段轨迹、聚合、日期筛选、回放、候选停留统计、最新点闪动及指定时间前后查询。每分钟全量读取缓存，播放时暂缓刷新。仅管理员可访问数据。最新点是最后上报位置。

## 隐私与限制
不包含真实定位数据或数据库凭据。HA 本地配置保存连接信息，请保护配置备份。地图脚本及底图依赖第三方网络服务；尚未实现离线资源或坐标转换。仅支持单实例及单条混合数据流；多设备应使用独立表或视图。尚未在实际 HA 环境验证，请先备份并测试。候选停留不代表精确停留时长。
