require 'xcodeproj'
require 'pathname'
root = Pathname.new(ARGV.fetch(0)).expand_path
repo = Pathname.new(__dir__).parent
project_path = Dir.glob(root.join('**/*.xcodeproj').to_s).first or abort 'Missing Xcode project'
project = Xcodeproj::Project.open(project_path)
target = project.targets.find { |t| t.product_type == 'com.apple.product-type.application' } or abort 'Missing containing app'
extension = project.targets.find { |t| t.product_type == 'com.apple.product-type.app-extension' } or abort 'Missing Safari extension'
{target => 'com.hiepqtv.HbookAI', extension => 'com.hiepqtv.HbookAI.Extension'}.each do |app_target, identifier|
  app_target.build_configurations.each do |config|
    config.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = identifier
  end
end
group = project.main_group.new_group('Hbook QT AI')
%w[HbookQTNative.mm HbookQTService.swift].each do |name|
  ref = group.new_file(repo.join('ios/qt', name).to_s)
  target.source_build_phase.add_file_reference(ref)
end
lib = group.new_file(repo.join('build/qt-runtime/libMNN.a').to_s)
target.frameworks_build_phase.add_file_reference(lib)
package = project.new(Xcodeproj::Project::Object::XCRemoteSwiftPackageReference)
package.repositoryURL = 'https://github.com/weichsel/ZIPFoundation.git'
package.requirement = {'kind' => 'exactVersion', 'version' => '0.9.20'}
project.root_object.package_references << package
product = project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
product.package = package
product.product_name = 'ZIPFoundation'
target.package_product_dependencies << product
build_file = project.new(Xcodeproj::Project::Object::PBXBuildFile)
build_file.product_ref = product
target.frameworks_build_phase.files << build_file
target.build_configurations.each do |config|
  config.build_settings['SWIFT_OBJC_BRIDGING_HEADER'] = repo.join('ios/qt/HbookQTNative.h').to_s
  config.build_settings['SWIFT_ACTIVE_COMPILATION_CONDITIONS'] = ['$(inherited)', 'HBOOK_QT_AI']
  config.build_settings['HEADER_SEARCH_PATHS'] = ['$(inherited)', repo.join('build/qt-runtime/include').to_s, repo.join('ios/qt').to_s]
  config.build_settings['LIBRARY_SEARCH_PATHS'] = ['$(inherited)', repo.join('build/qt-runtime').to_s]
  config.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'
  config.build_settings['GCC_ENABLE_CPP_EXCEPTIONS'] = 'YES'
  config.build_settings['OTHER_LDFLAGS'] = ['$(inherited)', '-lc++']
end
project.save
puts 'Linked pinned MNN CPU runtime, QT sources and ZIPFoundation into containing app only'
