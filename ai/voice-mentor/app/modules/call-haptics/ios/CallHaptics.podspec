Pod::Spec.new do |s|
  s.name         = 'CallHaptics'
  s.version      = '1.0.0'
  s.summary      = 'A vibration that also works during a call'
  s.author       = 'Harihar Code Studio'
  s.homepage     = 'https://github.com/harryharihar/harihar-code-studio'
  s.license      = 'MIT'
  s.platforms    = { :ios => '16.4' }
  s.source       = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
