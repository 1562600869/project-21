# Android 崩溃日志分析器

从Android日志文件中提取崩溃堆栈，按异常类型分组统计出现次数，并输出排名前5的崩溃报告。

## 功能特性

- ✅ 自动识别 `E/AndroidRuntime: FATAL EXCEPTION` 崩溃标记
- ✅ 提取主要异常和 Caused by 链
- ✅ 按根本原因分组统计
- ✅ 生成 Top 5 崩溃报告
- ✅ 显示崩溃示例和完整堆栈
- ✅ 支持导出详细报告到文件

## 使用方法

### 基本用法

```bash
node src/crash-analyzer.js <日志文件路径>
```

### 导出详细报告

```bash
node src/crash-analyzer.js <日志文件路径> [输出文件路径]
```

### 示例

```bash
# 分析示例日志并在控制台显示报告
node src/crash-analyzer.js sample_android.log

# 分析日志并导出详细报告到文件
node src/crash-analyzer.js sample_android.log crash_report.txt
```

## 支持的日志格式

脚本支持标准的 Android logcat 格式：

```
2024-01-15 10:23:45.123  1234-1234/com.example.app E/AndroidRuntime: FATAL EXCEPTION: main
    Process: com.example.app, PID: 1234
    java.lang.NullPointerException: Attempt to invoke virtual method...
        at com.example.app.MainActivity.onCreate(MainActivity.java:42)
        at android.app.Activity.performCreate(Activity.java:8000)
        ...
```

## 输出示例

```
================================================================================
Android 崩溃分析报告
================================================================================
日志文件: sample_android.log
总崩溃数: 15
================================================================================

【Top 5 崩溃类型】

#1 java.lang.NullPointerException
   出现次数: 6
   占比: 40.0%

   崩溃示例:
   [1] 时间: 2024-01-15 10:23:45.123
       异常: java.lang.NullPointerException: Attempt to invoke virtual method...
       堆栈:
         at com.example.app.MainActivity.updateUI(MainActivity.java:45)
         at com.example.app.MainActivity.onCreate(MainActivity.java:23)
         ...

#2 java.lang.IllegalStateException
   出现次数: 4
   占比: 26.7%
   ...
```

## 提取规则

1. **崩溃开始标记**: 包含 `E/AndroidRuntime: FATAL EXCEPTION:` 的行
2. **异常类型**: 匹配 `java.*Exception/Error` 或 `android.*Exception/Error` 格式
3. **Caused by 链**: 识别 `Caused by:` 后的异常类型
4. **根本原因**: 优先使用最后一个 Caused by 的异常类型进行分组
5. **堆栈跟踪**: 收集所有以 `at` 开头的行

## 项目结构

```
.
├── src/
│   └── crash-analyzer.js    # 主脚本文件
├── sample_android.log        # 示例日志文件
├── package.json
└── README.md
```

## 要求

- Node.js >= 12.0.0
- 无第三方依赖，仅使用 Node.js 内置模块

## 许可证

MIT
