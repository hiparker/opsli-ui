import type { BuildOptions, Plugin } from 'vite'

export function buildConfig(edition: 'arco' | 'antd'): BuildOptions {
  const uiPattern =
    edition === 'arco'
      ? /[\\/]node_modules[\\/](@arco-design)[\\/]/
      : /[\\/]node_modules[\\/](antd|@ant-design|rc-|@rc-component)[\\/]/
  return {
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-data',
              test: /[\\/]node_modules[\\/](@tanstack|zustand|axios|dayjs)[\\/]/,
              priority: 25,
            },
            {
              name: 'vendor-icons',
              test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-ui',
              test: uiPattern,
              priority: 15,
            },
          ],
        },
      },
    },
  }
}

// 在打包阶段检查实际模块图，避免通过共享包意外引入另一个 UI 库
export function isolateEdition(edition: 'arco' | 'antd'): Plugin {
  const other = edition === 'arco' ? '/node_modules/antd/' : '/node_modules/@arco-design/web-react/'
  return {
    name: 'opsli-isolate-edition',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const raw of chunk.moduleIds) {
          const id = raw.replaceAll('\\', '/')
          if (
            id.includes(other) ||
            id.includes('/packages/business/src/demo.') ||
            id.includes('/packages/business/src/examples/') ||
            id.includes('/packages/business/src/quick-login.') ||
            id.includes('/vue-admin-better/') ||
            id.includes('/packages/testing/')
          )
            this.error('禁止打包跨应用模块或开发示例 ' + id)
        }
      }
    },
  }
}
