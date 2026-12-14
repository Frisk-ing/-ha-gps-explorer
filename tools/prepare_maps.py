#!/usr/bin/env python3
"""Prepare Protomaps v4 maps for GPS Explorer (Python 3.9+, standard library)."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request
import zipfile


BUILDS = "https://build-metadata.protomaps.dev/builds.json"
CLI_VERSION = "1.31.2"
# SHA-256 digests from the official protomaps/go-pmtiles release.
CLI_HASHES = {
    ("Windows", "x86_64"): "a658baa4d7e55020aef6ca17bd9ff9faa1582671266b36f58c52db0ac8e785a1",
    ("Windows", "arm64"): "8780a17453c63af757917a694cbbb50b943db89cc3f1b07e6fd62c1ff8e6963b",
    ("Linux", "x86_64"): "3ed7dbf4ec2e6dfe5e25b6f70d1ffc932729f93c86db353bf514dd71010a312f",
    ("Linux", "arm64"): "f8bd47e7ea866863489cad588fbaf2f31f42e5821f7a03f009b3769f05801cb1",
    ("Darwin", "x86_64"): "1f0dc02eee6c58312dd6c509faee1b5c32f0596568af1bf51f1b034e7a88a65b",
    ("Darwin", "arm64"): "40528f7f616fcbf91207cd48c8fc023d213f6d86c0cbf1f748732803d1880f3d",
}

# A geographic envelope, including adjacent waters and some neighboring land.
# Split the Far East at the antimeridian to keep each ring unambiguous.
ASIA = {
    "type": "MultiPolygon",
    "coordinates": [
        [[
            [25, 34], [31, 34], [34, 26], [41, 11], [70, -2], [90, -2],
            [95, -12], [142, -12], [142, 10], [148, 23], [148, 42],
            [165, 50], [180, 50], [180, 83], [45, 83], [45, 58],
            [44, 48], [39, 44], [25, 44], [25, 34],
        ]],
        [[[-180, 54], [-167, 54], [-167, 75], [-180, 75], [-180, 54]]],
    ],
}


def get_https(url, limit):
    try:
        with urllib.request.urlopen(url, timeout=120) as response:
            return response.read(limit)
    except urllib.error.URLError:
        # Windows' curl can use the system trust store when Python lacks a CA.
        curl = shutil.which("curl.exe" if os.name == "nt" else "curl")
        if not curl:
            raise
        return subprocess.check_output([
            curl, "--fail", "--silent", "--show-error", "--location", "--proto", "=https",
            "--max-time", "120", "--max-filesize", str(limit), url,
        ])


def find_cli(explicit, tools_dir):
    if explicit:
        return explicit.resolve(strict=True)
    installed = shutil.which("pmtiles")
    if installed:
        return Path(installed)

    system = platform.system()
    machine = platform.machine().lower()
    arch = {"amd64": "x86_64", "aarch64": "arm64"}.get(machine, machine)
    digest = CLI_HASHES.get((system, arch))
    if digest is None:
        raise ValueError("当前平台需要先安装 go-pmtiles，然后用 --cli 指定程序路径。")
    sep = "-" if system == "Darwin" else "_"
    suffix = ".tar.gz" if system == "Linux" else ".zip"
    filename = f"go-pmtiles{sep}{CLI_VERSION}_{system}_{arch}{suffix}"
    release = f"https://github.com/protomaps/go-pmtiles/releases/download/v{CLI_VERSION}"
    print(f"下载并校验官方工具 {filename}", flush=True)
    archive = get_https(f"{release}/{filename}", 24 * 1024 * 1024)
    if hashlib.sha256(archive).hexdigest() != digest:
        raise ValueError("go-pmtiles 的 SHA-256 校验失败。请检查下载来源或使用 --cli。")
    exe = tools_dir / ("pmtiles.exe" if system == "Windows" else "pmtiles")
    if suffix == ".zip":
        with zipfile.ZipFile(io.BytesIO(archive)) as package:
            exe.write_bytes(package.read(exe.name))
    else:
        with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as package:
            with package.extractfile(exe.name) as binary, exe.open("wb") as output:
                shutil.copyfileobj(binary, output)
    exe.chmod(0o700)
    return exe


def source_archive(args):
    if args.source:
        return str(args.source.resolve(strict=True))
    if args.build:
        if not re.fullmatch(r"[0-9]{8}", args.build):
            raise ValueError("--build 应为官方构建日期 YYYYMMDD。")
        key = args.build + ".pmtiles"
    else:
        builds = json.loads(get_https(BUILDS, 2 * 1024 * 1024))
        key = max((
            build["key"] for build in builds
            if build.get("version", "").startswith("4.")
            and re.fullmatch(r"[0-9]{8}\.pmtiles", build["key"])
        ), default=None)
        if not key:
            raise ValueError("官方目录中没有可用的 Protomaps v4 构建。")
    return "https://build.protomaps.com/" + key


def verify(cli, archive, maxzoom):
    subprocess.run([cli, "verify", archive], check=True)
    with archive.open("rb") as stream:
        header = stream.read(127)
    if len(header) != 127 or header[:8] != b"PMTiles\x03" or header[99:102] != bytes([1, 0, maxzoom]):
        raise ValueError(f"{archive.name} 应是覆盖 0–{maxzoom} 级的 PMTiles v3 矢量数据。")
    metadata = json.loads(subprocess.check_output([cli, "show", archive, "--metadata"]))
    if not str(metadata.get("version", "")).startswith("4.") or metadata.get("name") != "Protomaps Basemap":
        raise ValueError("需要 Protomaps Basemap v4 数据。")


def prepare(args):
    args.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="gps-tools-") as tools_dir:
        cli = find_cli(args.cli, Path(tools_dir))
        region = Path(tools_dir) / "asia.geojson"
        region.write_text(json.dumps(ASIA), encoding="utf-8")
        source = None
        for area, zoom in [("world", args.world_maxzoom), ("asia", args.asia_maxzoom)]:
            if args.only and args.only != area:
                continue
            dest = args.output / (area + ".pmtiles")
            if dest.exists() and not args.replace and not args.dry_run:
                verify(cli, dest, zoom)
                print(f"已存在并通过校验，跳过 {dest}。更新时添加 --replace。")
                continue
            if source is None:
                source = source_archive(args)
                print(f"来源 {source}", flush=True)
            print(f"提取 {area} 0–{zoom} 级", flush=True)
            # Place the temporary file beside its destination so publication is atomic.
            with tempfile.TemporaryDirectory(dir=args.output, prefix=".gps-map-") as stage:
                partial = Path(stage) / dest.name
                cmd = [cli, "extract", source, partial, f"--maxzoom={zoom}"]
                if area == "asia":
                    cmd.append(f"--region={region}")
                if args.dry_run:
                    cmd.append("--dry-run")
                subprocess.run(cmd, check=True)
                if not args.dry_run:
                    verify(cli, partial, zoom)
                    if dest.exists() and not args.replace:
                        raise FileExistsError(f"目标文件已创建，请检查 {dest}。")
                    os.replace(partial, dest)
                    print(f"完成 {dest} ({dest.stat().st_size:,} 字节)", flush=True)


def parse_args():
    parser = argparse.ArgumentParser(
        description="为 GPS Explorer 提取全球概览和亚洲详细地图，亚洲数据可达数十 GB。",
        epilog="默认使用最新的 Protomaps v4 构建。优先使用系统 pmtiles，否则下载并校验官方程序。"
               "地图来源 © OpenStreetMap contributors / Protomaps。",
    )
    parser.add_argument("-o", "--output", type=Path, required=True, help="地图包输出目录")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--build", help="指定 Protomaps 官方构建日期 YYYYMMDD")
    source.add_argument("--source", type=Path, help="使用本地 Protomaps v4 全球 PMTiles 文件")
    parser.add_argument("--cli", type=Path, help="已安装的 go-pmtiles 程序路径")
    parser.add_argument("--only", choices=["asia", "world"], help="只制备一种地图包")
    parser.add_argument("--world-maxzoom", type=int, choices=range(9), default=8, help="全球概览最大级别，默认 8")
    parser.add_argument("--asia-maxzoom", type=int, choices=range(16), default=15, help="亚洲最大级别，默认 15")
    parser.add_argument("--dry-run", action="store_true", help="读取索引，估算体积和请求数")
    parser.add_argument("--replace", action="store_true", help="每个新包通过校验后替换同名旧包")
    return parser.parse_args()


if __name__ == "__main__":
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    try:
        prepare(parse_args())
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"制备失败，已完成的地图包可继续使用。{error}")
