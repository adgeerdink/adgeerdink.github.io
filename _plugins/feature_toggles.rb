# Switches the blog and news sections on or off with `features:` in _config.yml:
#
#   features:
#     blog: false
#
# A disabled section loses its collection items and every page whose front
# matter has `feature: <name>` (such as /blog/ or /nieuws/). Menus and the
# home page check the same setting, so no links to the section remain.
module FeatureToggles
  COLLECTIONS = { "blog" => "posts", "news" => "news" }.freeze

  def self.disabled?(site, feature)
    site.config.fetch("features", {}).fetch(feature, true) == false
  end

  Jekyll::Hooks.register :site, :post_read do |site|
    COLLECTIONS.each do |feature, collection|
      next unless disabled?(site, feature)

      site.collections[collection]&.docs&.clear
      site.pages.reject! { |page| page.data["feature"] == feature }
      site.collections.each_value do |coll|
        coll.docs.reject! { |doc| doc.data["feature"] == feature }
      end
      Jekyll.logger.info "Features:", "#{feature} is switched off"
    end
  end
end
