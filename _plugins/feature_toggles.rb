# Decides which parts of the site exist, from `features:` in _config.yml and
# from the content that is present:
#
# 1. A section that is switched off loses its items and its pages.
# 2. Items with `example: true` only exist in local builds, never on the live site.
# 3. A section without any items is hidden too.
#
# Pages opt in with `feature: <name>` in their front matter. Templates and menus
# read the result from `site.available.<name>` (true or false).
module FeatureToggles
  # feature name => collection that must contain items
  COLLECTIONS = {
    "blog" => "posts",
    "news" => "news",
    "portfolio" => "portfolio",
    "agenda" => "agenda",
    "paintings" => "paintings",
    "publications" => "publications",
    "testimonials" => "testimonials"
  }.freeze

  def self.enabled?(site, feature)
    site.config.fetch("features", {}).fetch(feature, true) != false
  end

  Jekyll::Hooks.register :site, :post_read do |site|
    if Jekyll.env == "production"
      site.collections.each_value { |coll| coll.docs.reject! { |doc| doc.data["example"] == true } }
    end

    available = {}
    site.config.fetch("features", {}).each_key { |feature| available[feature] = enabled?(site, feature) }

    COLLECTIONS.each do |feature, collection|
      docs = site.collections[collection]&.docs
      docs&.clear unless enabled?(site, feature)
      available[feature] = docs.to_a.any?
    end

    hidden = available.reject { |_, on| on }.keys
    site.pages.reject! { |page| hidden.include?(page.data["feature"]) }
    site.collections.each_value do |coll|
      coll.docs.reject! { |doc| hidden.include?(doc.data["feature"]) }
    end

    site.config["available"] = available
    Jekyll.logger.info "Hidden sections:", hidden.join(", ") unless hidden.empty?
  end
end
